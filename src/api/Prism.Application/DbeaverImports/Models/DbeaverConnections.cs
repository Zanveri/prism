using Prism.Application.Common.Texts;
using Prism.Application.Connections.Models;
using Prism.Application.Connections.Models.Dtos;
using Prism.Application.ConnectionTransfers.Models;
using Prism.Application.Folders.Models;
using Prism.Core.Extensions;
using Prism.Infrastructure.Databases.Models;
using Prism.Infrastructure.Vault.Models;
using System.Globalization;
using System.Resources;
using System.Text.Json;

namespace Prism.Application.DbeaverImports.Models;

/// <summary>
/// RN-DBEAVER-009 a 013: o objeto de uma conexão do `data-sources*.json` do DBeaver (e o usuário e a senha dela, do `credentials-config.json`) traduzido para o
/// que o Prism grava, na forma do arquivo do Prism (`FileValue`). O banco pelo `provider` e pelo `driver`; o host, a porta, o banco de dados e o servidor Informix
/// pelos campos ou pela URL JDBC; o ambiente e as proteções pelo tipo de conexão; e o que o Prism não grava, para a prévia dizer. Os campos de texto passam depois
/// pelas regras da criação (`ImportAnalysis`): o que aqui se recusa é só o que o DBeaver sabe (o banco, a URL, a variável, o que falta).
/// </summary>
internal static class DbeaverConnections
{
    /// <summary>Os textos, no idioma do pedido: <c>DbeaverConnections.resx</c> (português) e as traduções ao lado.</summary>
    private static readonly ResourceManager Texts = new(typeof(DbeaverConnections));

    /// <summary>O corte do nome do banco que o Prism não tem e do modelo de autenticação, quando aparecem na frase ou na prévia.</summary>
    private const int ShownNameLength = 60;

    /// <summary>RN-DBEAVER-018: o ID do DBeaver é gravado na origem da conexão (até 128 caracteres); o vazio, o maior e o com caractere de controle ou de direção do texto não são gravados.</summary>
    public static string IDInvalidMessage => Texts.Get("IDInvalid");

    private static readonly FileValue True = new(JsonValueKind.True, null);
    private static readonly FileValue False = new(JsonValueKind.False, null);

    /// <summary>
    /// A conexão traduzida, ou nula quando não entra nem aparece: a que tem `origin` (vem de uma fonte externa do DBeaver, e não do arquivo, RN-DBEAVER-007).
    /// <paramref name="folderPath"/> é o caminho da pasta já montado (o `folder` da conexão), e <paramref name="login"/>, o que o `credentials-config` traz dela.
    /// </summary>
    public static DbeaverConnectionModel? Map(string id, JsonElement connection, string folderPath, IReadOnlyDictionary<string, DbeaverType> fileTypes, DbeaverLogin? login)
    {
        if (connection.TryGetProperty("origin", out var origin) && origin.ValueKind is not (JsonValueKind.Null or JsonValueKind.Undefined))
            return null;

        var provider = Text(connection, "provider");
        var driver = Text(connection, "driver");
        var name = Text(connection, "name");
        var savePassword = Flag(connection, "save-password");
        var configuration = Child(connection, "configuration");

        // O tipo de conexão: o ambiente, o "Confirmar execução SQL" e as restrições de permissão do tipo (RN-DBEAVER-012).
        var environment = DbeaverEnvironments.Resolve(Text(configuration, "type"), Text(configuration, "color"), fileTypes);
        var permissionRestricted = environment.PermissionRestricted || HasPermissionRestriction(Child(connection, "security"));
        var readOnly = Flag(connection, "read-only") || permissionRestricted;

        var authModel = Blank(Text(configuration, "auth-model"));
        var nonNative = authModel is not null && !string.Equals(authModel, "native", StringComparison.OrdinalIgnoreCase);
        var user = nonNative && !string.Equals(authModel, "postgres_pgpass", StringComparison.OrdinalIgnoreCase)
            ? null
            : Blank(Text(configuration, "user")) ?? Blank(login?.User);

        // O DBeaver aplica por último o usuário e a senha não vazios do próprio `configuration` (#6564). A senha sem usuário não vem (RN-TRANSF-015), e o
        // `postgres_pgpass` traz o usuário, sem a senha, que vinha do arquivo pgpass.
        var password = nonNative ? null : NotEmpty(Text(configuration, "password")) ?? NotEmpty(login?.Password);
        if (user is null)
            password = null;

        var engine = EngineOf(provider, driver);
        var network = Network(Child(configuration, "handlers"), login);
        var leftOut = LeftOut(connection, configuration, environment, network, permissionRestricted, authModel, nonNative);

        var resolved = engine is null ? Unresolved() : ResolveServer(engine.Value, configuration);
        var refusal = IDIsInvalid(id)
            ? IDInvalidMessage
            : engine is null
                ? Texts.Get("UnknownEngine", UnknownEngineName(provider, driver))
                : resolved.Refusal ?? VariableRefusal(user);

        var model = new DbeaverConnectionModel(
            id, folderPath, refusal, engine,
            name is null || string.IsNullOrWhiteSpace(name) ? FileValue.Absent : Of(name),
            engine is { } known ? Of(known.ToString()) : FileValue.Absent,
            resolved.Host is null ? FileValue.Absent : Of(resolved.Host),
            resolved.PortValue,
            resolved.Database is null ? FileValue.Absent : Of(resolved.Database),
            user is null ? FileValue.Absent : Of(user),
            password is null ? FileValue.Absent : Of(password),
            environment.Name is null ? FileValue.Absent : Of(environment.Name),
            environment.Color is null ? FileValue.Absent : Of(environment.Color),
            environment.ConfirmAll ? Of("all") : FileValue.Absent,
            readOnly ? True : False,
            engine == EDatabaseEngine.Informix ? DbeaverJdbcUrl.PortNumber(resolved.PortText) : null,
            engine == EDatabaseEngine.Informix ? resolved.InformixServer : null,
            environment.DbeaverType,
            nonNative ? TextRules.Cut(authModel!, ShownNameLength) : null,
            engine is null ? [] : leftOut(resolved),
            savePassword,
            password is not null,
            network.Ssh,
            network.Proxy);

        return model;
    }

    private static bool IDIsInvalid(string id)
        => id.Length is 0 or > VaultConnectionOrigin.IDMaxLength || TextRules.HasControlOrDirection(id);

    /// <summary>RN-DBEAVER-009: o banco pelo `provider` e pelo `driver` da conexão (nunca pelo começo do ID dela, que é só o driver de quando foi criada).</summary>
    public static EDatabaseEngine? EngineOf(string? provider, string? driver)
    {
        if (Is(provider, "postgresql") && (Is(driver, "postgres-jdbc") || Is(driver, "postgresql")))
            return EDatabaseEngine.PostgreSql;

        if (Is(provider, "db2") && Is(driver, "db2"))
            return EDatabaseEngine.Db2;

        if (Is(provider, "generic") && Is(driver, "informix"))
            return EDatabaseEngine.Informix;

        if (Is(provider, "mysql") && (Is(driver, "mysql8") || Is(driver, "mysql5") || Is(driver, "mysql3") || Is(driver, "mysql") || Is(driver, "mysql_jdbc")))
            return EDatabaseEngine.MySql;

        return null;
    }

    /// <summary>
    /// O nome do banco que o Prism não tem, para a frase "O Prism ainda não tem este banco (MySQL).": o que o Prism conhece pelo driver e, senão, o `driver` como veio
    /// (ou o provedor, sem ele), cortado em 60 e sem caractere de controle nem de direção do texto.
    /// </summary>
    public static string UnknownEngineName(string? provider, string? driver)
    {
        var key = $"{provider}|{driver}".ToLowerInvariant();
        (string Contains, string Name)[] known =
        [
            ("db2_zos", "Db2 for z/OS"), ("db2_i", "Db2 for IBM i"), ("iseries", "Db2 for IBM i"), ("as400", "Db2 for IBM i"),
            ("mysql", "MySQL"), ("mariadb", "MariaDB"), ("oracle", "Oracle"), ("sqlserver", "SQL Server"), ("mssql", "SQL Server"), ("sqlite", "SQLite"),
            ("greenplum", "Greenplum"), ("redshift", "Redshift"), ("cockroach", "CockroachDB"), ("timescale", "TimescaleDB"), ("h2", "H2"), ("derby", "Derby"), ("mongo", "MongoDB")
        ];

        foreach (var (contains, name) in known)
            if (key.Contains(contains, StringComparison.Ordinal))
                return name;

        var raw = Blank(driver) ?? Blank(provider) ?? "desconhecido";
        var clean = new string([.. raw.Where(character => !TextRules.IsControlOrDirection(character))]);

        return TextRules.Cut(clean.Length == 0 ? "desconhecido" : clean, ShownNameLength);
    }

    /// <summary>O host, a porta, o banco de dados e o servidor Informix já escolhidos entre os campos e a URL, e o motivo de não servir (nulo quando serve).</summary>
    private sealed record ResolvedServer(string? Host, string? PortText, FileValue PortValue, string? Database, string? InformixServer, string? Refusal);

    private static ResolvedServer Unresolved()
        => new(null, null, FileValue.Absent, null, null, null);

    /// <summary>
    /// RN-DBEAVER-010: com `MANUAL` ou sem tipo, os campos; com `URL`, a URL; e, com host, porta, servidor e banco de dados todos vazios e a URL preenchida, a
    /// URL, como no DBeaver. A porta ausente é a padrão do banco (5432 no PostgreSQL e 50000 no Db2); no Informix, a conexão não é importável. O banco de dados
    /// ausente: `postgres` no PostgreSQL; no Db2 e no Informix, a conexão não é importável.
    /// </summary>
    private static ResolvedServer ResolveServer(EDatabaseEngine engine, JsonElement configuration)
    {
        var host = Blank(Text(configuration, "host"));
        var portText = Blank(PortText(configuration));
        var database = Blank(Text(configuration, "database"));
        var server = Blank(Text(configuration, "server"));
        var url = Blank(Text(configuration, "url"));
        var configurationType = Blank(Text(configuration, "configurationType"));

        var manual = configurationType is null || string.Equals(configurationType, "MANUAL", StringComparison.OrdinalIgnoreCase);
        var useUrl = url is not null && (string.Equals(configurationType, "URL", StringComparison.OrdinalIgnoreCase) || (manual && host is null && portText is null && database is null && server is null));

        if (useUrl)
        {
            var parsed = DbeaverJdbcUrl.TryParse(engine, url!);
            if (parsed is null)
            {
                var beginning = DbeaverJdbcUrl.Beginning(url!);

                return Unresolved() with { Refusal = beginning.Length == 0 ? Texts.Get("JdbcUrlUnreadable") : Texts.Get("JdbcUrlUnreadableAt", beginning) };
            }

            host = parsed.Host;
            portText = parsed.Port;
            database = parsed.Database;
            server = parsed.Server;
        }

        // A variável do DBeaver (`${…}`) no host, na porta ou no banco de dados: o Prism não as tem. O usuário é conferido adiante.
        if (HasVariable(host) || HasVariable(portText) || HasVariable(database))
            return Unresolved() with { Refusal = VariablesMessage };

        if (host is null)
            return Unresolved() with { Refusal = Texts.Get("NoHost") };

        FileValue port;
        if (portText is not null)
            port = DbeaverJdbcUrl.PortNumber(portText) is not null ? new FileValue(JsonValueKind.Number, portText) : Of(portText);
        else if (engine == EDatabaseEngine.Informix)
            return Unresolved() with { Host = host, Refusal = Texts.Get("NoPort") };
        else
        {
            portText = engine switch
            {
                EDatabaseEngine.PostgreSql => "5432",
                EDatabaseEngine.MySql => "3306",
                _ => "50000"
            };
            port = new FileValue(JsonValueKind.Number, portText);
        }

        if (database is null)
        {
            if (engine != EDatabaseEngine.PostgreSql)
                return Unresolved() with { Host = host, Refusal = Texts.Get("NoDatabase") };

            database = "postgres";
        }

        return new ResolvedServer(host, portText, port, database, engine == EDatabaseEngine.Informix ? server : null, null);
    }

    private static string VariablesMessage => Texts.Get("Variables");

    /// <summary>O usuário com uma variável do DBeaver também deixa a conexão não importável (RN-DBEAVER-010).</summary>
    private static string? VariableRefusal(string? user)
        => HasVariable(user) ? VariablesMessage : null;

    private static bool HasVariable(string? text)
        => text is not null && text.Contains("${", StringComparison.Ordinal);

    /// <summary>
    /// RN-DBEAVER-013: o que o Prism não grava, na ordem da especificação. Devolve a função porque o servidor Informix só se sabe depois de escolhidos os campos ou
    /// a URL.
    /// </summary>
    private static Func<ResolvedServer, IReadOnlyList<string>> LeftOut(JsonElement connection, JsonElement configuration, DbeaverEnvironments.Resolved environment, NetworkHandlers network, bool permissionRestricted, string? authModel, bool nonNative)
    {
        var driverProperties = NotEmpty(Child(configuration, "properties"))
            || (Child(configuration, "provider-properties") is { ValueKind: JsonValueKind.Object } providerProperties && providerProperties.EnumerateObject().Any(property => !property.Name.StartsWith("@dbeaver-", StringComparison.Ordinal)));

        var bootstrapObject = Child(configuration, "bootstrap");
        var bootstrap = NotEmpty(Child(bootstrapObject, "query")) || Blank(Text(bootstrapObject, "defaultCatalog")) is not null || Blank(Text(bootstrapObject, "defaultSchema")) is not null;
        var autocommitOff = bootstrapObject.ValueKind == JsonValueKind.Object && bootstrapObject.TryGetProperty("autocommit", out var autocommit) && autocommit.ValueKind == JsonValueKind.False;
        var events = NotEmpty(Child(configuration, "events"));

        var filters = NotEmpty(Child(connection, "filters")) || (connection.ValueKind == JsonValueKind.Object && connection.EnumerateObject().Any(property => property.Name.StartsWith("navigator-", StringComparison.Ordinal) && property.Value.ValueKind == JsonValueKind.True));

        return resolved =>
        {
            var left = new List<string>();
            if (resolved.InformixServer is not null)
                left.Add(DbeaverLeftOut.InformixServer);

            if (network.TunnelLeftOut)
                left.Add(DbeaverLeftOut.SshTunnel);

            if (network.ProxyLeftOut)
                left.Add(DbeaverLeftOut.Proxy);

            if (network.SslLeftOut)
                left.Add(DbeaverLeftOut.Ssl);

            if (driverProperties)
                left.Add(DbeaverLeftOut.DriverProperties);

            if (bootstrap)
                left.Add(DbeaverLeftOut.Bootstrap);

            if (autocommitOff)
                left.Add(DbeaverLeftOut.AutocommitOff);

            if (events)
                left.Add(DbeaverLeftOut.Events);

            if (nonNative && authModel is not null)
                left.Add(DbeaverLeftOut.AuthModel);

            if (environment.ConfirmDataChangeOnly)
                left.Add(DbeaverLeftOut.ConfirmDataChange);

            if (permissionRestricted)
                left.Add(DbeaverLeftOut.Permissions);

            if (filters)
                left.Add(DbeaverLeftOut.NavigatorFilters);

            if (environment.Cut)
                left.Add(DbeaverLeftOut.EnvironmentCut);

            if (environment.Invalid)
                left.Add(DbeaverLeftOut.EnvironmentInvalid);

            return left;
        };
    }

    /// <summary>`security.permission-restrictions` com ao menos uma das quatro permissões que o DBeaver tira (`edit.data`, `edit.meta`, `edit.execute` e `import.data`).</summary>
    public static bool HasPermissionRestriction(JsonElement security)
    {
        var restrictions = Child(security, "permission-restrictions");

        return restrictions.ValueKind == JsonValueKind.Array
            && restrictions.EnumerateArray().Any(item => item.ValueKind == JsonValueKind.String && item.GetString() is "edit.data" or "edit.meta" or "edit.execute" or "import.data");
    }

    /// <summary>
    /// RN-REDE-008: os `handlers` ligados da conexão (o DBeaver só grava os ligados; o `enabled` falso explícito não conta). O túnel SSH (`ssh_tunnel`, por senha ou
    /// por chave) e o proxy SOCKS (`socks_proxy`) vêm para o Prism quando passam nas regras do formulário, com o usuário e o segredo do `credentials-config`
    /// (`network/…`), gravado quando o "Salvar senha" do handler está marcado ou a senha veio. O que não vem fica de fora (RN-DBEAVER-013): o túnel pelo agente SSH, com saltos, sem host
    /// ou sem usuário, um segundo túnel, o SSL (as propriedades do DBeaver não são as do Prism) e qualquer outro handler, que conta como túnel.
    /// </summary>
    private static NetworkHandlers Network(JsonElement handlers, DbeaverLogin? login)
    {
        ConnectionSshSettings? ssh = null;
        ConnectionProxySettings? proxy = null;
        bool tunnelLeftOut = false, proxyLeftOut = false, sslLeftOut = false;
        if (handlers.ValueKind != JsonValueKind.Object)
            return new NetworkHandlers(null, null, false, false, false);

        foreach (var handler in handlers.EnumerateObject())
        {
            if (handler.Value.ValueKind != JsonValueKind.Object || (handler.Value.TryGetProperty("enabled", out var enabled) && enabled.ValueKind == JsonValueKind.False))
                continue;

            var type = Text(handler.Value, "type");
            var key = handler.Name.ToLowerInvariant();
            var properties = Child(handler.Value, "properties");
            // O "Salvar senha" do handler; o DBeaver só põe a senha no credentials-config quando a salva, então a senha que veio também conta.
            var savePassword = Flag(handler.Value, "save-password");
            if (string.Equals(type, "PROXY", StringComparison.OrdinalIgnoreCase) || key.Contains("proxy", StringComparison.Ordinal) || key.Contains("socks", StringComparison.Ordinal))
            {
                // Só o `socks_proxy` vem, uma vez; outro handler de proxy fica de fora sem tirar o que já veio.
                var mapped = proxy is null && key == "socks_proxy" ? ProxyOf(properties, login?.Proxy, savePassword) : null;
                proxy ??= mapped;
                proxyLeftOut |= mapped is null;
            }
            else if (key.Contains("ssl", StringComparison.Ordinal))
                sslLeftOut = true;
            else
            {
                var mapped = ssh is null && key == "ssh_tunnel" ? SshOf(properties, login?.Tunnel, savePassword) : null;
                ssh ??= mapped;
                tunnelLeftOut |= mapped is null;
            }
        }

        return new NetworkHandlers(ssh, proxy, tunnelLeftOut, proxyLeftOut, sslLeftOut);
    }

    private static ConnectionSshSettings? SshOf(JsonElement properties, DbeaverLogin? login, bool savePassword)
    {
        var authType = Text(properties, "authType")?.Trim().ToUpperInvariant() ?? "PASSWORD";
        if (authType is not ("PASSWORD" or "PUBLIC_KEY") || (properties.ValueKind == JsonValueKind.Object && properties.EnumerateObject().Any(property => property.Name.Contains("jump", StringComparison.OrdinalIgnoreCase))))
            return null;

        var input = new ConnectionSshInputDto
        {
            Host = Blank(Text(properties, "host")) ?? string.Empty,
            Port = NumberOf(properties, "port") ?? 22,
            UserName = Blank(login?.User) ?? string.Empty,
            AuthMethod = authType == "PUBLIC_KEY" ? "privateKey" : "password",
            PrivateKeyPath = authType == "PUBLIC_KEY" ? Blank(Text(properties, "keyPath")) : null,
            Secret = NotEmpty(login?.Password),
            SaveCredentials = savePassword || NotEmpty(login?.Password) is not null,
            IgnoreHostVerification = Flag(properties, "bypassHostVerification") || Text(properties, "bypassHostVerification") is "true",
            KeepAliveIntervalMs = NumberOf(properties, "aliveInterval") ?? 0,
            TunnelTimeoutMs = NumberOf(properties, "sshConnectTimeout") ?? 0,
            LocalHost = Blank(Text(properties, "localHost")),
            LocalPort = NumberOf(properties, "localPort") ?? 0,
            RemoteHost = Blank(Text(properties, "remoteHost")),
            RemotePort = NumberOf(properties, "remotePort") ?? 0
        };

        return ConnectionRules.SshRefusal(input) is null ? ConnectionRules.NormalizeSsh(input) : null;
    }

    private static ConnectionProxySettings? ProxyOf(JsonElement properties, DbeaverLogin? login, bool savePassword)
    {
        var input = new ConnectionProxyInputDto
        {
            Host = Blank(Text(properties, "socks-host")) ?? string.Empty,
            Port = NumberOf(properties, "socks-port") ?? 1080,
            UserName = Blank(login?.User),
            Password = NotEmpty(login?.Password),
            SaveCredentials = savePassword || NotEmpty(login?.Password) is not null
        };

        return ConnectionRules.ProxyRefusal(input) is null ? ConnectionRules.NormalizeProxy(input) : null;
    }

    /// <summary>Um número inteiro do DBeaver, que grava as propriedades como texto ou como número JSON; nulo sem ele, vazio ou que não é um inteiro sem sinal.</summary>
    private static int? NumberOf(JsonElement element, string name)
        => element.ValueKind == JsonValueKind.Object && element.TryGetProperty(name, out var value)
            && (value.ValueKind == JsonValueKind.Number ? value.GetRawText() : value.ValueKind == JsonValueKind.String ? value.GetString()?.Trim() : null) is { Length: > 0 } text
            && int.TryParse(text, NumberStyles.None, CultureInfo.InvariantCulture, out var number) ? number : null;

    /// <summary>O túnel e o proxy que vêm, e o que fica de fora.</summary>
    private sealed record NetworkHandlers(ConnectionSshSettings? Ssh, ConnectionProxySettings? Proxy, bool TunnelLeftOut, bool ProxyLeftOut, bool SslLeftOut)
    {
        public override string ToString()
            => nameof(NetworkHandlers);
    }

    /// <summary>A porta como o DBeaver a grava, texto ou número JSON.</summary>
    private static string? PortText(JsonElement configuration)
    {
        if (configuration.ValueKind != JsonValueKind.Object || !configuration.TryGetProperty("port", out var port))
            return null;

        return port.ValueKind switch
        {
            JsonValueKind.String => port.GetString(),
            JsonValueKind.Number => port.GetRawText(),
            _ => null
        };
    }

    /// <summary>A senha como veio (não é aparada: o espaço faz parte dela); a vazia é "sem senha".</summary>
    private static string? NotEmpty(string? text)
        => string.IsNullOrEmpty(text) ? null : text;

    private static bool NotEmpty(JsonElement element)
        => element.ValueKind switch
        {
            JsonValueKind.Object => element.EnumerateObject().Any(),
            JsonValueKind.Array => element.GetArrayLength() > 0,
            JsonValueKind.String => !string.IsNullOrWhiteSpace(element.GetString()),
            _ => false
        };

    private static string? Text(JsonElement element, string name)
        => element.ValueKind == JsonValueKind.Object && element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    private static bool Flag(JsonElement element, string name)
        => element.ValueKind == JsonValueKind.Object && element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.True;

    private static JsonElement Child(JsonElement element, string name)
        => element.ValueKind == JsonValueKind.Object && element.TryGetProperty(name, out var value) ? value : default;

    private static string? Blank(string? text)
        => string.IsNullOrWhiteSpace(text) ? null : text.Trim();

    private static bool Is(string? text, string expected)
        => string.Equals(text?.Trim(), expected, StringComparison.OrdinalIgnoreCase);

    private static FileValue Of(string text)
        => new(JsonValueKind.String, text);
}
