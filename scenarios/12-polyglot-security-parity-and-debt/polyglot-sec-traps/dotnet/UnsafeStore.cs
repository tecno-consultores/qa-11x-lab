using System.Runtime.Serialization.Formatters.Binary;

namespace SecTrap;

public class UnsafeStore
{
    public object DeserializePayload(System.IO.Stream stream)
    {
        var formatter = new BinaryFormatter();
        return formatter.Deserialize(stream);
    }

    public string BuildQuery(dynamic db, string userId)
    {
        return db.Users.FromSqlRaw($"SELECT * FROM users WHERE id = '{userId}'").ToString();
    }
}
