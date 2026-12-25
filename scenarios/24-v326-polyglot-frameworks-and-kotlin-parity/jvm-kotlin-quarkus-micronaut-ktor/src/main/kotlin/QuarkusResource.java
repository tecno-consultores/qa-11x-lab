@Path("/api/quarkus")
public class QuarkusResource {
  @GET
  @Path("/items")
  public String list() {
    return "[]";
  }
}
