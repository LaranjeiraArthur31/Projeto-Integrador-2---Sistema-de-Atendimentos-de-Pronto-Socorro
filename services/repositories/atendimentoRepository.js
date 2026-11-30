// Acesso às tabelas atendimento, triagem e atendimento_medico. Cada operação que
// grava mais de uma tabela roda dentro de emTransacao.
import { randomBytes } from 'node:crypto';
import { emTransacao } from './transacao.js';
import { salvarPacientePorCpf, atualizarPaciente } from './pacienteRepository.js';
import { idProfissionalAtivo } from './profissionalRepository.js';
import { naoEncontrado } from '../utils/erros.js';
import { STATUS_BANCO_PARA_TELA } from '../utils/constantes.js';
import { pacienteParaColunas, validarConsulta, validarPaciente, validarTriagem } from '../utils/validacoes.js';
import {
  garantirAlteravel, garantirConsultaPermitida, garantirMedicacoesNaAlta,
  garantirTriagemPermitida, statusParaBanco, erroCancelamentoFinalizado
} from '../utils/regrasAtendimento.js';

const SELECT_ATENDIMENTO = `
  SELECT a.id_atendimento, a.numero_atendimento, a.data_hora_chegada, a.status,
         p.nome_completo, p.data_nascimento, p.sexo, p.cpf, p.rg,
         p.nome_pai, p.nome_mae, p.endereco, p.telefone,
         t.id_triagem, t.pressao_arterial, t.temperatura, t.frequencia_cardiaca,
         t.queixa_principal, t.classificacao_manchester, t.id_enfermeiro,
         m.id_atendimento_medico, m.medicacoes_prescritas,
         m.observacoes AS observacoes_medicas, m.diagnostico, m.id_medico
    FROM atendimento a
    JOIN paciente p ON p.id_paciente = a.id_paciente
    LEFT JOIN triagem t ON t.id_atendimento = a.id_atendimento
    LEFT JOIN atendimento_medico m ON m.id_atendimento = a.id_atendimento
`;

// Linha do banco -> formato que as telas usam (o mesmo da API desde o início).
function paraTela(linha) {
  return {
    id: linha.numero_atendimento,
    dbId: linha.id_atendimento,
    nome: linha.nome_completo,
    nascimento: linha.data_nascimento,
    sexo: linha.sexo,
    cpf: linha.cpf,
    rg: linha.rg,
    pai: linha.nome_pai,
    mae: linha.nome_mae,
    endereco: linha.endereco,
    telefone: linha.telefone,
    criadoEm: linha.data_hora_chegada,
    status: STATUS_BANCO_PARA_TELA[linha.status],
    queixaPrincipal: linha.queixa_principal,
    triagem: linha.id_triagem ? {
      pa: linha.pressao_arterial,
      temp: linha.temperatura,
      bpm: linha.frequencia_cardiaca,
      queixas: linha.queixa_principal,
      classificacao: linha.classificacao_manchester.toLowerCase(),
      id_profissional: linha.id_enfermeiro
    } : null,
    medico: linha.id_atendimento_medico ? {
      medicacoes: linha.medicacoes_prescritas,
      observacoes: linha.observacoes_medicas,
      diagnostico: linha.diagnostico,
      id_profissional: linha.id_medico
    } : null
  };
}

async function buscarPorId(executor, idAtendimento) {
  const { rows } = await executor.query(`${SELECT_ATENDIMENTO} WHERE a.id_atendimento = $1`, [idAtendimento]);
  return rows[0] ? paraTela(rows[0]) : null;
}

// FOR UPDATE trava a linha até o COMMIT: duas pessoas salvando o mesmo atendimento
// ao mesmo tempo esperam uma pela outra, e a regra é conferida no dado já atualizado.
async function travarAtendimento(cliente, codigo) {
  const { rows } = await cliente.query(
    'SELECT id_atendimento, id_paciente FROM atendimento WHERE numero_atendimento = $1 FOR UPDATE', [codigo]
  );
  if (!rows.length) throw naoEncontrado('Atendimento não encontrado');
  const atendimento = await buscarPorId(cliente, rows[0].id_atendimento);
  garantirAlteravel(atendimento);
  return { ...atendimento, idPaciente: rows[0].id_paciente };
}

async function alterarStatus(cliente, idAtendimento, statusBanco) {
  await cliente.query('UPDATE atendimento SET status = $1 WHERE id_atendimento = $2', [statusBanco, idAtendimento]);
}

// A identidade (IDENTITY) reserva o id sem disputa entre criações concorrentes;
// o número AT0001 é gerado a partir dele logo em seguida.
async function inserirAtendimento(cliente, idPaciente, idRecepcionista) {
  const { rows } = await cliente.query(`
    INSERT INTO atendimento (numero_atendimento, id_paciente, id_recepcionista)
    VALUES ($1, $2, $3) RETURNING id_atendimento
  `, [randomBytes(10).toString('hex'), idPaciente, idRecepcionista]);
  const idAtendimento = rows[0].id_atendimento;
  await cliente.query('UPDATE atendimento SET numero_atendimento = $1 WHERE id_atendimento = $2',
    [`AT${String(idAtendimento).padStart(4, '0')}`, idAtendimento]);
  return idAtendimento;
}

// Paciente como está no banco, nos nomes da tela, para mesclar com a edição.
function pacienteDaTela(atendimento) {
  const { nome, cpf, rg, mae, pai, nascimento, sexo, telefone, endereco } = atendimento;
  return { nome, cpf, rg, mae, pai, nascimento, sexo, telefone, endereco };
}

export function criarAtendimentoRepository(pool) {
  async function listarAtendimentos() {
    const { rows } = await pool.query(`${SELECT_ATENDIMENTO} ORDER BY a.data_hora_chegada DESC, a.id_atendimento DESC`);
    return rows.map(paraTela);
  }

  async function buscarAtendimento(codigo) {
    const { rows } = await pool.query(`${SELECT_ATENDIMENTO} WHERE a.numero_atendimento = $1`, [codigo]);
    return rows[0] ? paraTela(rows[0]) : null;
  }

  // Recepção: grava (ou atualiza, pelo CPF) o paciente e abre o atendimento.
  async function criarAtendimento(dados, idRecepcionista) {
    const paciente = validarPaciente(pacienteParaColunas(dados), dados);
    return emTransacao(pool, async (cliente) => {
      const idPaciente = await salvarPacientePorCpf(cliente, paciente);
      const idConferido = await idProfissionalAtivo(cliente, idRecepcionista, 'Recepcionista');
      const idAtendimento = await inserirAtendimento(cliente, idPaciente, idConferido);
      return buscarPorId(cliente, idAtendimento);
    });
  }

  // Recepção: corrige os dados do paciente enquanto o atendimento não terminou.
  async function alterarPaciente(codigo, dados) {
    return emTransacao(pool, async (cliente) => {
      const atendimento = await travarAtendimento(cliente, codigo);
      const completo = { ...pacienteDaTela(atendimento), ...dados };
      const paciente = validarPaciente(pacienteParaColunas(completo), dados);
      // Edição altera o paciente deste atendimento (pelo id), nunca outro achado pelo CPF.
      await atualizarPaciente(cliente, atendimento.idPaciente, paciente);
      return buscarPorId(cliente, atendimento.dbId);
    });
  }

  // Enfermagem: grava a triagem e encaminha o atendimento ao médico.
  async function registrarTriagem(codigo, dados, idEnfermeiro) {
    return emTransacao(pool, async (cliente) => {
      const atendimento = await travarAtendimento(cliente, codigo);
      garantirTriagemPermitida(atendimento, dados);
      await alterarStatus(cliente, atendimento.dbId, statusParaBanco(dados.status));
      const idConferido = await idProfissionalAtivo(cliente, idEnfermeiro, 'Enfermeiro');
      const triagem = { id_atendimento: atendimento.dbId, id_enfermeiro: idConferido, ...validarTriagem(dados.triagem) };
      const colunas = Object.keys(triagem);
      // Uma triagem por atendimento (UNIQUE id_atendimento): se já existir, é substituída.
      await cliente.query(`
        INSERT INTO triagem (${colunas.join(', ')})
        VALUES (${colunas.map((_, i) => `$${i + 1}`).join(', ')})
        ON CONFLICT (id_atendimento) DO UPDATE SET
          ${colunas.slice(1).map((coluna) => `${coluna} = EXCLUDED.${coluna}`).join(', ')}
      `, Object.values(triagem));
      return buscarPorId(cliente, atendimento.dbId);
    });
  }

  // Médico: grava a consulta; com status "confirmado" dá alta e fecha o horário.
  async function registrarConsulta(codigo, dados, idMedico) {
    return emTransacao(pool, async (cliente) => {
      const atendimento = await travarAtendimento(cliente, codigo);
      garantirConsultaPermitida(atendimento, dados);
      const statusBanco = statusParaBanco(dados.status);
      garantirMedicacoesNaAlta(statusBanco, dados.medico.medicacoes);
      await alterarStatus(cliente, atendimento.dbId, statusBanco);
      const idConferido = await idProfissionalAtivo(cliente, idMedico, 'Medico');
      const { medicacoes, diagnostico, observacoes } = validarConsulta(dados.medico);
      await cliente.query(`
        INSERT INTO atendimento_medico
          (id_atendimento, id_medico, medicacoes_prescritas, diagnostico, observacoes)
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (id_atendimento) DO UPDATE SET id_medico = EXCLUDED.id_medico,
          medicacoes_prescritas = EXCLUDED.medicacoes_prescritas,
          diagnostico = EXCLUDED.diagnostico, observacoes = EXCLUDED.observacoes
      `, [atendimento.dbId, idConferido, medicacoes, diagnostico, observacoes]);
      if (statusBanco === 'FINALIZADO') {
        // COALESCE mantém o horário da primeira alta se a consulta for salva de novo.
        await cliente.query(`
          UPDATE atendimento_medico SET data_hora_fim = COALESCE(data_hora_fim, CURRENT_TIMESTAMP)
           WHERE id_atendimento = $1
        `, [atendimento.dbId]);
      }
      return buscarPorId(cliente, atendimento.dbId);
    });
  }

  // Cancelamento lógico: o registro continua no banco com status CANCELADO.
  // Devolve false se o código não existe.
  async function cancelarAtendimento(codigo) {
    const resultado = await pool.query(
      "UPDATE atendimento SET status = 'CANCELADO' WHERE numero_atendimento = $1 AND status <> 'FINALIZADO'",
      [codigo]
    );
    if (resultado.rowCount > 0) return true;
    const { rows } = await pool.query('SELECT status FROM atendimento WHERE numero_atendimento = $1', [codigo]);
    if (!rows.length) return false;
    throw erroCancelamentoFinalizado();
  }

  return {
    listarAtendimentos, buscarAtendimento, criarAtendimento, alterarPaciente,
    registrarTriagem, registrarConsulta, cancelarAtendimento
  };
}
