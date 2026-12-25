import io.micronaut.http.annotation.Controller
import io.micronaut.http.annotation.Get

@Controller("/api/micro")
class MicronautCtrl {
  @Get("/ping")
  fun ping(): String = "pong"
}
