namespace Prism.Infrastructure.Databases.Models;

/// <summary>
/// RN-EDIT-003: onde a sessão está, para um nome escrito sem o banco ou sem o esquema: o que a própria sessão respondeu, numa consulta de uma linha, depois de um
/// comando que pode ter trocado um dos dois (RN-SQL-024).
/// </summary>
/// <param name="Database">O banco atual; nulo quando é o da abertura da sessão, ou quando o banco não tem outro além do esquema (MySQL, ClickHouse, Db2).</param>
/// <param name="Schema">O esquema atual; no Informix, o usuário, por quem o nome sem dono se resolve no banco `MODE ANSI` e no sinônimo privado.</param>
public sealed record SessionPlace(string? Database, string? Schema);
