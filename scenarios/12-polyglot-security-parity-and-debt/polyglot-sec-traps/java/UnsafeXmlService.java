package com.acme.sectrap;

import java.io.InputStream;
import java.io.ObjectInputStream;
import java.security.MessageDigest;
import java.sql.Statement;
import javax.xml.parsers.DocumentBuilderFactory;

public class UnsafeXmlService {
    public Object loadObject(InputStream in) throws Exception {
        return new ObjectInputStream(in).readObject();
    }

    public void runDynamicSql(Statement stmt, String tenantId) throws Exception {
        stmt.executeQuery("SELECT * FROM invoices WHERE tenant_id = '" + tenantId + "'");
    }

    public byte[] weakHash(byte[] data) throws Exception {
        return MessageDigest.getInstance("MD5").digest(data);
    }

    public DocumentBuilderFactory unsafeXmlFactory() {
        return DocumentBuilderFactory.newInstance();
    }
}
