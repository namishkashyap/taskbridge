using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using TaskString.Core;
using Windows.Media.Core;
using Windows.Media.Playback;
using Windows.Media.SpeechSynthesis;

namespace TaskString.Pages;

/// <summary>Today, all tasks, done, and what a search found.</summary>
public sealed partial class TasksPage : UserControl
{
    MediaPlayer? voice;
    public TasksPage() => InitializeComponent();

    public void Fill(IReadOnlyList<TaskItem> active, string view)
    {
        if (view == "today") Line.Show(active);
        var (groups, head, brief) = view switch
        {
            "all" => (App.Engine.ByDevice ? Lists.ForDevices(active, App.Engine.Makers, App.Engine.AddedBy) : Lists.ForAll(active), "All tasks", Words.Plural(active.Count(t => !t.Done), "open task")),
            "done" => (Lists.ForDone(active), "Done", Words.Plural(active.Count(t => t.Done), "task") + " finished"),
            _ => (Lists.ForToday(active), Words.LongDay(Words.Ymd(DateTime.Today)), Lists.Brief(active)),
        };
        Put(groups, head, brief, view, view switch
        {
            "all" => ("\uE8FD", "No open tasks. Write one below."),
            "done" => ("\uE73E", "Finished tasks show up here."),
            _ => ("\uE8BF", "Nothing planned for today. Write a task below, the way you would say it."),
        });
    }
    public void Found(IReadOnlyList<TaskItem> active, string words)
    {
        var groups = Lists.Found(active, words);
        Put(groups, $"Search for “{words.Trim()}”", Words.Plural(groups.Sum(g => g.Items.Count), "task") + " found", "find", ("\uE721", "No task has these words in its name or notes."));
    }
    void Put(List<Group> groups, string head, string brief, string view, (string, string) none)
    {
        if (Head.Text != head) Head.Text = head;
        Brief.Text = brief;
        Line.Visibility = view == "today" ? Visibility.Visible : Visibility.Collapsed;
        Aloud.Visibility = view == "today" ? Visibility.Visible : Visibility.Collapsed;
        By.Visibility = view == "all" && App.Engine.Makers.Count > 1 ? Visibility.Visible : Visibility.Collapsed;
        By.SelectedIndex = App.Engine.ByDevice ? 1 : 0;
        List.Show(groups, view);
        Empty.Visibility = groups.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
        (EmptyIcon.Glyph, EmptyText.Text) = none;
    }

    void OnBy(object sender, SelectionChangedEventArgs e)
    {
        if (By.Visibility == Visibility.Visible && By.SelectedIndex >= 0 && App.Engine.ByDevice != (By.SelectedIndex == 1)) App.Engine.ByDevice = By.SelectedIndex == 1;
    }

    async void OnAloud(object sender, RoutedEventArgs e)
    {
        if (voice != null) { Quiet(); return; }
        var v = voice = new MediaPlayer();
        v.MediaEnded += (_, _) => DispatcherQueue.TryEnqueue(Quiet);
        AloudText.Text = "Stop"; AloudIcon.Glyph = "\uE71A";
        try
        {
            using var speaker = new SpeechSynthesizer();
            var sound = await speaker.SynthesizeTextToStreamAsync(Lists.Brief(App.Engine.Active, true));
            if (voice != v) return;
            v.Source = MediaSource.CreateFromStream(sound, sound.ContentType);
            v.Play();
        }
        catch (Exception x) { Quiet(); App.Window.Say("Windows could not read it aloud: " + x.Message); }
    }
    void Quiet() { voice?.Dispose(); voice = null; AloudText.Text = "Read my day"; AloudIcon.Glyph = "\uE767"; }
}
