// Erros com status HTTP. Qualquer camada lança um ErroHttp e o middleware
// de erros (middlewares/erros.js) monta a resposta num lugar só.

export class ErroHttp extends Error {
  constructor(status, mensagem) {
    super(mensagem);
    this.status = status;
  }
}

export const dadosInvalidos = (mensagem) => new ErroHttp(400, mensagem);
export const naoAutenticado = () => new ErroHttp(401, 'Faça login para continuar');
export const proibido = (mensagem) => new ErroHttp(403, mensagem);
export const naoEncontrado = (mensagem) => new ErroHttp(404, mensagem);
