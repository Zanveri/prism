namespace Prism.Infrastructure.Drivers.Models;

/// <summary>
/// O registro de uma instalação (`install.json`, dentro da pasta do driver), gravado antes de a pasta ganhar o nome definitivo.
/// RN-DRIVER-003 e 009: guarda o aceite (a licença, a versão do driver e a data) e o hash do pacote de onde os arquivos saíram. Os dois
/// últimos campos são o SHA-512 do assembly gerenciado e da biblioteca nativa principal como foram extraídos: é contra eles que a
/// partida confere os arquivos antes de carregar o driver. `Dependencies` diz o mesmo de cada pacote de que o driver depende: o registro
/// de uma instalação feita quando o catálogo ainda não os trazia não os tem, e o driver volta a pedir a instalação.
/// `OtherAssembliesSha512` são os hashes dos outros assemblies do pacote do driver, na ordem do catálogo.
/// </summary>
internal sealed record DriverInstallRecord(string DriverID, string Version, string PackageID, string PackageSha512, DriverLicense License, DateTimeOffset AcceptedAt, string ManagedAssemblySha512, string? NativeLibrarySha512 = null, IReadOnlyList<DriverDependencyRecord>? Dependencies = null, IReadOnlyList<string>? OtherAssembliesSha512 = null);

/// <summary>Uma dependência instalada junto do driver: o pacote de onde saiu, a licença dele e o SHA-512 do que ela põe para ser carregado.</summary>
internal sealed record DriverDependencyRecord(string PackageID, string Version, string PackageSha512, DriverLicense License, string? ManagedAssemblySha512 = null, string? NativeLibrarySha512 = null);
