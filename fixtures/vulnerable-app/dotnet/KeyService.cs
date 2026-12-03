using System.Net.Security;
using System.Security.Authentication;
using System.Security.Cryptography;

namespace Acme.Keys;

public sealed class KeyService
{
    public RSA CreateIdentity() => RSA.Create(2048); // pqe-expect: rsa@high

    public byte[] Wrap(RSA rsa, byte[] key) => rsa.Encrypt(key, RSAEncryptionPadding.OaepSHA256); // pqe-expect: rsa@critical

    public ECDiffieHellman CreateExchange() => ECDiffieHellman.Create(ECCurve.NamedCurves.nistP256); // pqe-expect: ecdh@critical

    public byte[] LegacyHash(byte[] data)
    {
        using var md5 = MD5.Create(); // pqe-expect: md5@high
        return md5.ComputeHash(data);
    }

    public SslProtocols Protocols => SslProtocols.Tls | SslProtocols.Tls12; // pqe-expect: tls-legacy@critical
}
