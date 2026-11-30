// Erros com status HTTP. Qualquer camada lança um ErroHttp e o middleware
// de erros (middlewares/erros.js) monta a resposta num lugar só.

export class ErroHttp extends Error {
  constructor(status, mensagem, code) {
    super(mensagem);
    this.status = status;
    // O code ajuda os testes e o log a reconhecer o tipo do erro.
    if (code) this.code = code;
  }
}

export const dadosInvalidos = (mensagem) => new ErroHttp(400, mensagem, 'INVALID_DATA');
export const naoAutenticado = () => new ErroHttp(401, 'Faça login para continuar');
export const proibido = (mensagem) => new ErroHttp(403, mensagem, 'FORBIDDEN');
export const naoEncontrado = (mensagem) => new ErroHttp(404, mensagem);
