// Constantes de negócio do servidor: cargos, páginas de cada cargo e status.

export const CARGOS = ['Medico', 'Enfermeiro', 'Recepcionista'];

// Página inicial de cada cargo (para onde o login e o "/" redirecionam).
export const PAGINA_INICIAL_POR_CARGO = {
  Recepcionista: '/recepcao/recepcao.html',
  Enfermeiro: '/triagem/triagem.html',
  Medico: '/medico/medico.html'
};

export const PAGINA_LOGIN = '/auth/login.html';

// Pasta da web que só um cargo pode abrir. O painel é de qualquer usuário logado.
export const CARGO_POR_PASTA = { recepcao: 'Recepcionista', triagem: 'Enfermeiro', medico: 'Medico' };
export const PASTA_PAINEL = 'painel';

// Nome do perfil usado nas mensagens sobre profissional ativo.
export const PERFIL_POR_CARGO = { Recepcionista: 'recepcao', Enfermeiro: 'enfermeiro', Medico: 'medico' };

// A tela usa nomes em minúsculas; o banco guarda em maiúsculas.
export const STATUS_TELA_PARA_BANCO = {
  'aguardando-triagem': 'AGUARDANDO_TRIAGEM',
  'aguardando-medico': 'AGUARDANDO_MEDICO',
  'em-atendimento': 'EM_ATENDIMENTO',
  confirmado: 'FINALIZADO',
  cancelado: 'CANCELADO'
};

export const STATUS_BANCO_PARA_TELA = Object.fromEntries(
  Object.entries(STATUS_TELA_PARA_BANCO).map(([tela, banco]) => [banco, tela])
);

export const CLASSIFICACOES_MANCHESTER = ['VERMELHO', 'LARANJA', 'AMARELO', 'VERDE', 'AZUL'];

export const MSG_REGISTRO = 'Informe o registro no conselho (CRM/COREN) para este cargo';
