using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using TaskString.Core;
using Windows.Storage.Pickers;
using Windows.System;

namespace TaskString.Pages;

public sealed partial class SettingsPage : UserControl
{
    bool filling = true;
    HubConfig now = new();

    public SettingsPage() => InitializeComponent();

    static void Choose(ComboBox box, string tag) => box.SelectedItem = box.Items.OfType<ComboBoxItem>().FirstOrDefault(i => (string)i.Tag == tag);
    static string Chosen(ComboBox box) => (string)((ComboBoxItem)box.SelectedItem).Tag;

    public async Task Load()
    {
        filling = true;
        Choose(Theme, App.Look.Theme);
        Wall.IsEnabled = App.Engine.Board.Look != null || App.Look.Accent == "wall";
        Wall.Content = App.Engine.Board.Look is { } l ? $"Like my wall ({l.Name})" : "Like my wall";
        Choose(Accent, App.Look.Accent);
        (DayFrom.SelectedTime, DayTo.SelectedTime) = (TimeSpan.FromMinutes(App.Look.Day.From), TimeSpan.FromMinutes(App.Look.Day.To));
        About.Text = $"Task String {App.Engine.Pair?.Version}. Everything stays on your own devices: this PC keeps the main copy and your phone keeps its own.";
        Show(await App.Engine.Config());
        Updates([]);
    }
    void Show(HubConfig? c)
    {
        filling = true;
        // The switches tell of this filling a moment later; after that it is the user who changes them.
        DispatcherQueue.TryEnqueue(Microsoft.UI.Dispatching.DispatcherQueuePriority.Low, () => filling = false);
        foreach (var part in Hub1.Children.Concat(Hub2.Children).OfType<Control>()) part.IsEnabled = c != null;
        if (c == null) return;
        now = c;
        Choose(SignIn, c.OpenOnSignIn);
        Choose(OpenAs, c.OpenAs);
        Brief.IsOn = c.DigestEnabled;
        BriefTime.SelectedTime = TimeSpan.ParseExact(c.DigestTime, @"hh\:mm", CultureInfo.InvariantCulture);
        OpenAt.IsOn = c.OpenDashboardAtDigest;
        Ntfy.Text = c.NtfyUrl;
        Remind.IsOn = c.RemindTimedTasks;
        BriefAt.IsEnabled = BriefOpen.IsEnabled = c.DigestEnabled;
        RemindRow.IsEnabled = c.NtfyUrl != "";
    }
    async void Keep(string name, JsonNode value)
    {
        if (filling) return;
        if (await App.Engine.SetConfig(name, value) is { } c) { Show(c); return; }
        App.Window.Say("It was not saved. The sync part of Task String does not answer.");
        Show(now);
    }

    int asked;
    async void Updates(JsonObject ask)
    {
        var mine = ++asked;
        var u = await App.Engine.Updates(ask);
        while (mine == asked)
        {
            Show(u);
            if (u is not { Busy: true } || !IsLoaded) return;
            await Task.Delay(700);
            if (mine == asked) u = await App.Engine.Updates([]) ?? u;
        }
    }
    void Show(UpdateState? u)
    {
        UpdatePart.Visibility = u is { State: not "off" } ? Visibility.Visible : Visibility.Collapsed;
        if (u == null) return;
        filling = true;
        DispatcherQueue.TryEnqueue(Microsoft.UI.Dispatching.DispatcherQueuePriority.Low, () => filling = false);
        var size = u.Size is { } s ? $" · {s / 1e6:0} MB" : "";
        var looked = u.CheckedAt > 0 ? " · looked " + DateTimeOffset.FromUnixTimeMilliseconds(u.CheckedAt).LocalDateTime.ToString("g") : "";
        (UpdateRow.Header, var more, var go) = u.State switch
        {
            "checking" => ("Looking for a new version…", "", ""),
            "available" => ($"Version {u.Version} is ready", (string.IsNullOrEmpty(u.Notes) ? "New version" : u.Notes) + size, "Update now"),
            "downloading" => ($"Downloading {u.Version}", $"{u.Progress}%{size}", ""),
            "installing" => ($"Installing {u.Version}", "This window closes for a moment", ""),
            "error" => ("That did not work", u.Message ?? "", "Try again"),
            _ => ("Task String is up to date", $"Version {u.Current}{looked}", "Look now"),
        };
        UpdateRow.Description = more;
        UpdateGo.Content = go;
        UpdateGo.Tag = u.State == "available" ? "install" : "check";
        UpdateGo.Visibility = go == "" ? Visibility.Collapsed : Visibility.Visible;
        UpdateGo.Style = u.State == "available" ? (Style)Application.Current.Resources["AccentButtonStyle"] : null;
        UpdateBar.Visibility = u.Busy ? Visibility.Visible : Visibility.Collapsed;
        UpdateBar.IsIndeterminate = u.State != "downloading";
        UpdateBar.Value = u.Progress;
        Choose(Channel, u.Channel);
        Auto.IsOn = u.Auto;
    }
    void OnUpdate(object s, RoutedEventArgs e) => Updates(new() { ["do"] = (string)UpdateGo.Tag });
    void OnChannel(object s, SelectionChangedEventArgs e) { if (!filling) Updates(new() { ["channel"] = Chosen(Channel), ["do"] = "check" }); }
    void OnAuto(object s, RoutedEventArgs e) { if (!filling) Updates(new() { ["auto"] = Auto.IsOn }); }

    void OnTheme(object s, SelectionChangedEventArgs e) { if (!filling) App.Look.Set("theme", Chosen(Theme)); }
    void OnHours(TimePicker s, TimePickerSelectedValueChangedEventArgs e)
    {
        if (filling || DayFrom.SelectedTime is not { } a || DayTo.SelectedTime is not { } b) return;
        if (b - a < TimeSpan.FromHours(1)) { App.Window.Say("The day has to be at least one hour long. The hours stay as they were."); return; }
        App.Look.Set("day", $"{(int)a.TotalMinutes},{(int)b.TotalMinutes}");
    }
    void OnAccent(object s, SelectionChangedEventArgs e) { if (!filling) App.Look.Set("accent", Chosen(Accent)); }
    void OnSignIn(object s, SelectionChangedEventArgs e) => Keep("openOnSignIn", Chosen(SignIn));
    void OnOpenAs(object s, SelectionChangedEventArgs e) => Keep("openAs", Chosen(OpenAs));
    void OnBrief(object s, RoutedEventArgs e) => Keep("digestEnabled", Brief.IsOn);
    void OnOpenAt(object s, RoutedEventArgs e) => Keep("openDashboardAtDigest", OpenAt.IsOn);
    void OnRemind(object s, RoutedEventArgs e) => Keep("remindTimedTasks", Remind.IsOn);
    void OnBriefTime(TimePicker s, TimePickerSelectedValueChangedEventArgs e) { if (e.NewTime is { } t) Keep("digestTime", t.ToString(@"hh\:mm", CultureInfo.InvariantCulture)); }
    void OnNtfy(object s, RoutedEventArgs e)
    {
        var url = Ntfy.Text.Trim();
        if (url == now.NtfyUrl) return;
        if (url != "" && !(Uri.TryCreate(url, UriKind.Absolute, out var u) && u.Scheme is "http" or "https")) { App.Window.Say("The ntfy address starts with https://"); return; }
        Keep("ntfyUrl", url);
    }
    void OnPage(object s, RoutedEventArgs e) => _ = Launcher.LaunchUriAsync(new Uri(App.Hub));

    async void OnExport(object s, RoutedEventArgs e)
    {
        var pick = new FileSavePicker { SuggestedFileName = "task-string-" + Words.Ymd(DateTime.Today), SuggestedStartLocation = PickerLocationId.DocumentsLibrary };
        pick.FileTypeChoices.Add("JSON", [".json"]);
        WinRT.Interop.InitializeWithWindow.Initialize(pick, WinRT.Interop.WindowNative.GetWindowHandle(App.Window));
        if (await pick.PickSaveFileAsync() is not { } f) return;
        try { File.WriteAllText(f.Path, JsonSerializer.Serialize([.. App.Engine.Active], Json.Default.ListTaskItem)); App.Window.Say("Saved as " + f.Name); }
        catch (Exception x) when (x is IOException or UnauthorizedAccessException) { App.Window.Say("It could not be saved: " + x.Message); }
    }
}
