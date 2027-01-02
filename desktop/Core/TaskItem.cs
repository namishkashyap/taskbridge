using System.Text.Json;
using System.Text.Json.Serialization;

namespace TaskString.Core;

/// <summary>One task, as every device and the hub keep it. See docs/architecture.md.</summary>
public sealed class TaskItem
{
    public string Id { get; set; } = "";
    public string Title { get; set; } = "";
    public string Notes { get; set; } = "";
    public string? Due { get; set; }          // YYYY-MM-DD
    public string? Time { get; set; }         // HH:MM
    public string? Repeat { get; set; }
    public int? Mins { get; set; }            // how long it takes
    public string Priority { get; set; } = "normal";
    public string Status { get; set; } = "todo";
    public long? StartedAt { get; set; }
    public long? DoneAt { get; set; }
    public long CreatedAt { get; set; }
    public long UpdatedAt { get; set; }
    public bool Deleted { get; set; }
    public string Device { get; set; } = "";     // who changed it last
    public string? By { get; set; }              // who added it: a device, "pc", "" when nobody knows; the hub fills it in

    [JsonIgnore] public bool Done => Status == "done";
    [JsonIgnore] public bool Doing => Status == "doing";
    [JsonIgnore] public bool High => Priority == "high";

    public TaskItem Copy() => (TaskItem)MemberwiseClone();

    /// <summary>The later change wins; the device id breaks a tie the same way everywhere.</summary>
    public static bool Newer(TaskItem a, TaskItem b) =>
        a.UpdatedAt > b.UpdatedAt || (a.UpdatedAt == b.UpdatedAt && string.CompareOrdinal(a.Device, b.Device) > 0);
}

public sealed class Meta
{
    public string DeviceId { get; set; } = "";
    public string Key { get; set; } = "";
    public string Epoch { get; set; } = "";
    public long LastSeq { get; set; }
    public long ClockOffset { get; set; }
    public long LastSyncAt { get; set; }
    public List<Maker> Ids { get; set; } = [];
    public bool ByDevice { get; set; }
}

/// <summary>This computer's own copy, so the app opens and works while the sync part is off.</summary>
public sealed class Saved
{
    public Meta Meta { get; set; } = new();
    public List<TaskItem> Tasks { get; set; } = [];
    public List<string> Dirty { get; set; } = [];
}

public sealed class SyncReply
{
    public string Epoch { get; set; } = "";
    public long Seq { get; set; }
    public long? ServerTime { get; set; }
    public List<TaskItem> Tasks { get; set; } = [];
}

public sealed class SentText
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Text { get; set; } = "";
    public long At { get; set; }
}

public sealed class Device
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public long LastSeen { get; set; }
    public bool Online { get; set; }
}

/// <summary>A device that is or was connected, with its number of 4 digits. "pc" is the one the hub runs on.</summary>
public sealed class Maker
{
    public string Id { get; set; } = "";
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    [JsonIgnore] public string Label => Name + " · " + Code;
}

public sealed class WallLook
{
    public string Name { get; set; } = "";
    /// <summary>ground, box, soft, strong, text, accent; six hex digits each</summary>
    public List<string> Colors { get; set; } = [];
}

public sealed class News
{
    public long Rev { get; set; }
    public string Epoch { get; set; } = "";
    public long Seq { get; set; }
    public string Name { get; set; } = "";
    public List<Device> Devices { get; set; } = [];
    public List<Maker> Ids { get; set; } = [];
    public List<SentText> Texts { get; set; } = [];
    public WallLook? Look { get; set; }
}

/// <summary>A phone that is asking to be connected right now.</summary>
public sealed class Phone
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Code { get; set; } = "";
    public string State { get; set; } = "";
}

public sealed class Nearby
{
    public List<Phone> Phones { get; set; } = [];
    public List<Device> Devices { get; set; } = [];
    public string Firewall { get; set; } = "unknown";
}

public sealed class Address
{
    public string Ip { get; set; } = "";
    public string SetupUrl { get; set; } = "";
}

public sealed class PairInfo
{
    public string Key { get; set; } = "";
    public string Name { get; set; } = "";
    public bool Https { get; set; }
    public string Version { get; set; } = "";
    public List<Address> Addresses { get; set; } = [];
}

/// <summary>New versions, as the hub tells of them (hub/updates.py).</summary>
public sealed class UpdateState
{
    public string State { get; set; } = "off";      // off, idle, checking, available, downloading, installing, error
    public string Current { get; set; } = "";
    public string? Version { get; set; }
    public string? Notes { get; set; }
    public string? Message { get; set; }
    public long? Size { get; set; }
    public int Progress { get; set; }
    public string Channel { get; set; } = "stable";
    public bool Auto { get; set; } = true;
    public long CheckedAt { get; set; }
    public bool Busy => State is "checking" or "downloading" or "installing";
}

public sealed class HubConfig
{
    public string OpenOnSignIn { get; set; } = "daily";
    public string OpenAs { get; set; } = "app";
    public bool DigestEnabled { get; set; } = true;
    public string DigestTime { get; set; } = "10:00";
    public bool OpenDashboardAtDigest { get; set; }
    public string NtfyUrl { get; set; } = "";
    public bool RemindTimedTasks { get; set; } = true;
}

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase, NumberHandling = JsonNumberHandling.AllowReadingFromString)]
[JsonSerializable(typeof(Saved))]
[JsonSerializable(typeof(SyncReply))]
[JsonSerializable(typeof(News))]
[JsonSerializable(typeof(Nearby))]
[JsonSerializable(typeof(PairInfo))]
[JsonSerializable(typeof(HubConfig))]
[JsonSerializable(typeof(UpdateState))]
[JsonSerializable(typeof(List<TaskItem>))]
public sealed partial class Json : JsonSerializerContext
{
}
