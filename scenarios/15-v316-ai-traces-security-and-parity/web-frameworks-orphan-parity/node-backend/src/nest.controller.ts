@Controller({ path: 'nest', version: '1' })
export class NestParityController {
  @Get('ok')
  ok(): { ok: boolean } {
    return { ok: true };
  }

  @Delete('orphan-item')
  orphanItem(): { deleted: boolean } {
    return { deleted: true };
  }
}
