using System.Formats.Asn1;
using System.Net;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text.Json.Nodes;

namespace TaskString.Hub;

/// <summary>
/// This computer's own certificates, for https on the home network. The authority that goes onto the phone is limited:
/// it can only speak for private addresses and .local names, never for a real website. The same files as hub/server.py.
/// </summary>
sealed class Certs(string dir)
{
    const int LeafDays = 397;
    string At(string name) => Path.Combine(dir, name);

    public X509Certificate2? Leaf { get; private set; }
    public byte[]? CaPem { get { try { return File.ReadAllBytes(At("ca.crt")); } catch (IOException) { return null; } } }
    public string Fingerprint { get; private set; } = "";

    static void Secret(string path, string text)
    {
        if (OperatingSystem.IsWindows()) { File.WriteAllText(path, text); return; }
        using var f = new FileStream(path, new FileStreamOptions { Mode = FileMode.Create, Access = FileAccess.Write, UnixCreateMode = UnixFileMode.UserRead | UnixFileMode.UserWrite });
        File.SetUnixFileMode(path, UnixFileMode.UserRead | UnixFileMode.UserWrite);     // also a file that was there
        f.Write(System.Text.Encoding.ASCII.GetBytes(text));
    }
    static X500DistinguishedName Name(string cn)
    {
        var b = new X500DistinguishedNameBuilder();
        b.AddCommonName(cn);
        b.AddOrganizationName("TaskBridge");
        return b.Build();
    }
    static byte[] Limits()
    {
        var w = new AsnWriter(AsnEncodingRules.DER);
        using (w.PushSequence())
        using (w.PushSequence(new Asn1Tag(TagClass.ContextSpecific, 0)))
        {
            foreach (var (net, mask) in new[] { ("10.0.0.0", "255.0.0.0"), ("172.16.0.0", "255.240.0.0"), ("192.168.0.0", "255.255.0.0"), ("100.64.0.0", "255.192.0.0"), ("127.0.0.0", "255.0.0.0") })
                using (w.PushSequence()) w.WriteOctetString([.. IPAddress.Parse(net).GetAddressBytes(), .. IPAddress.Parse(mask).GetAddressBytes()], new Asn1Tag(TagClass.ContextSpecific, 7));
            foreach (var dns in new[] { "local", "localhost" })
                using (w.PushSequence()) w.WriteCharacterString(UniversalTagNumber.IA5String, dns, new Asn1Tag(TagClass.ContextSpecific, 2));
        }
        return w.Encode();
    }

    X509Certificate2 Authority()
    {
        if (File.Exists(At("ca.json")) && File.Exists(At("ca.key")) && File.Exists(At("ca.crt"))) return X509Certificate2.CreateFromPemFile(At("ca.crt"), At("ca.key"));
        using var key = RSA.Create(2048);
        var cn = $"TaskBridge Local CA ({Net.HostLabel})";
        var q = new CertificateRequest(Name(cn), key, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        q.CertificateExtensions.Add(new X509BasicConstraintsExtension(true, true, 0, true));
        q.CertificateExtensions.Add(new X509KeyUsageExtension(X509KeyUsageFlags.DigitalSignature | X509KeyUsageFlags.KeyCertSign | X509KeyUsageFlags.CrlSign, true));
        q.CertificateExtensions.Add(new X509Extension("2.5.29.30", Limits(), true));
        q.CertificateExtensions.Add(new X509SubjectKeyIdentifierExtension(q.PublicKey, false));
        var now = DateTimeOffset.UtcNow;
        using var ca = q.CreateSelfSigned(now.AddHours(-1), now.AddDays(3650));
        Secret(At("ca.key"), key.ExportRSAPrivateKeyPem());
        File.WriteAllText(At("ca.crt"), ca.ExportCertificatePem());
        Files.Write(At("ca.json"), new JsonObject { ["cn"] = cn, ["created"] = now.ToUnixTimeSeconds() });
        File.Delete(At("server.json"));
        return X509Certificate2.CreateFromPemFile(At("ca.crt"), At("ca.key"));
    }

    /// <summary>Makes sure that there is a certificate for these addresses. True when it is another one than before.</summary>
    public bool Ensure(List<string> ips)
    {
        Directory.CreateDirectory(dir);
        using var ca = Authority();
        Fingerprint = Convert.ToHexStringLower(SHA256.HashData(ca.RawData));
        var info = Files.Read(At("server.json"));
        List<string> had = [.. (info?["ips"] as JsonArray ?? []).Select(x => x.Str()).OfType<string>()];
        var files = File.Exists(At("server.crt")) && File.Exists(At("server.key"));
        var made = false;
        if (!files || (info?["notAfter"].Whole() ?? 0) - DateTimeOffset.UtcNow.ToUnixTimeSeconds() < 30 * 86400 || ips.Except(had).Any())
        {
            List<string> all = [.. ips.Concat(had).Distinct().Take(16)];       // older networks stay valid: home and hotspot
            string[] dns = ["localhost", Net.HostLabel.ToLowerInvariant() + ".local"];
            using var key = RSA.Create(2048);
            var q = new CertificateRequest(Name(dns[1]), key, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
            q.CertificateExtensions.Add(new X509BasicConstraintsExtension(false, false, 0, true));
            q.CertificateExtensions.Add(new X509KeyUsageExtension(X509KeyUsageFlags.DigitalSignature | X509KeyUsageFlags.KeyEncipherment, true));
            q.CertificateExtensions.Add(new X509EnhancedKeyUsageExtension([new Oid("1.3.6.1.5.5.7.3.1")], false));
            var san = new SubjectAlternativeNameBuilder();
            foreach (var d in dns) san.AddDnsName(d);
            foreach (var ip in all.Prepend("127.0.0.1")) san.AddIpAddress(IPAddress.Parse(ip));
            q.CertificateExtensions.Add(san.Build());
            q.CertificateExtensions.Add(new X509SubjectKeyIdentifierExtension(q.PublicKey, false));
            q.CertificateExtensions.Add(X509AuthorityKeyIdentifierExtension.CreateFromCertificate(ca, true, false));
            var now = DateTimeOffset.UtcNow;
            var end = now.AddDays(LeafDays) < ca.NotAfter ? now.AddDays(LeafDays) : ca.NotAfter;
            using var leaf = q.Create(ca.SubjectName, X509SignatureGenerator.CreateForRSA(ca.GetRSAPrivateKey()!, RSASignaturePadding.Pkcs1), now.AddHours(-1), end, [(byte)(RandomNumberGenerator.GetInt32(1, 127)), .. RandomNumberGenerator.GetBytes(15)]);
            Secret(At("server.key"), key.ExportRSAPrivateKeyPem());
            File.WriteAllText(At("server.crt"), leaf.ExportCertificatePem());
            Files.Write(At("server.json"), new JsonObject { ["ips"] = new JsonArray([.. all.Select(x => (JsonNode)x)]), ["dns"] = new JsonArray(dns[0], dns[1]), ["notAfter"] = end.ToUnixTimeSeconds() });
            made = true;
        }
        if (made || Leaf == null)
        {
            var c = X509Certificate2.CreateFromPemFile(At("server.crt"), At("server.key"));
            // Windows' TLS does not take a key that is only in memory.
            Leaf = OperatingSystem.IsWindows() ? X509CertificateLoader.LoadPkcs12(c.Export(X509ContentType.Pkcs12), null) : c;
        }
        return made;
    }
}
