# Contrato da API/MCP — pdf-assina

Rotas/ferramentas detectadas no código: `/ByteRange`, `/api/v1/certificates/demo`, `/api/v1/nao-existe`, `/api/v1/sign`, `/api/v1/sign/demo`, `/api/v1/signatures`, `/api/v1/verify`, `/docs`, `/etc/`, `/health`.

Regras do contrato (ESP-05): validação na borda, erro genérico sem
vazar interno, autenticação/autorização fail-closed onde há escrita,
rate limit e timeout em chamada externa, idempotência em escrita
repetível, request-id e log JSON sem PII, `/health` para liveness.
Mudança incompatível sobe a versão maior (SemVer) e entra no CHANGELOG.
Carga: `tests/carga.k6.js` (p95 < 500ms) quando há serviço HTTP.
