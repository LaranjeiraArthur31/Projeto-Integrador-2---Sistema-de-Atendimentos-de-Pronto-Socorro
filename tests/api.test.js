import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../services/app.js';
import { criarRepositorios } from '../services/repositories/index.js';
import { emTransacao } from '../services/repositories/transacao.js';
import { dadosInvalidos, proibido } from '../services/utils/erros.js';

async function withServer(app, callback) {
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    const address = server.address();
    await callback(`http://127.0.0.1:${address.port}`);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

function makeRepository() {
  const user = { id_profissional: 1, nome_completo: 'Recepcionista Teste', cargo: 'Recepcionista', ativo: true };
  return {
    autenticar: async () => user,
    verificarConexao: async () => {},
    buscarProfissionalPorId: async (id) => String(id) === '1' ? user : null,
    cadastrarProfissional: async (data) => data,
    listarAtendimentos: async () => [{ id: 'AT0001', status: 'aguardando-triagem' }],
    buscarAtendimento: async (codigo) => codigo === 'AT0001'
      ? { id: 'AT0001', status: 'aguardando-triagem' }
      : null,
    criarAtendimento: async (data) => ({ ...data, id: 'AT0002', dbId: 2 }),
    alterarPaciente: async (codigo, data) => ({ ...data, id: codigo }),
    cancelarAtendimento: async () => true
  };
}

async function authenticatedFetch(baseUrl) {
  const response = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'teste@example.test', senha: 'senha-teste' })
  });
  assert.equal(response.status, 200);
  const cookie = response.headers.get('set-cookie').split(';')[0];
  return (url, options = {}) => fetch(url, {
    ...options, headers: { ...options.headers, Cookie: cookie }
  });
}

test('API atende rotas de saúde, web e atendimentos', async () => {
  const app = createApp(makeRepository());
  await withServer(app, async (baseUrl) => {
    const fetch = await authenticatedFetch(baseUrl);
    const health = await fetch(`${baseUrl}/health`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { status: 'ok', banco: 'conectado' });

    const web = await fetch(`${baseUrl}/recepcao/recepcao.html`);
    assert.equal(web.status, 200);
    assert.match(await web.text(), /Novo atendimento/);
    const home = await fetch(baseUrl);
    assert.equal(home.status, 200);
    assert.match(await home.text(), /Recepção/);

    // As rotas genéricas de tabela foram removidas: tudo passa por /atendimentos.
    const professionals = await fetch(`${baseUrl}/profissionais?perfil_acesso=enfermeiro`);
    assert.equal(professionals.status, 404);

    const list = await fetch(`${baseUrl}/atendimentos`);
    assert.equal((await list.json()).dados[0].id, 'AT0001');

    const detail = await fetch(`${baseUrl}/atendimentos/AT0001`);
    assert.equal((await detail.json()).dados.id, 'AT0001');

    const create = await fetch(`${baseUrl}/atendimentos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nome: 'Paciente Teste', cpf: '000.000.000-00' })
    });
    assert.equal(create.status, 201);
    assert.equal((await create.json()).dados.id, 'AT0002');
  });
});

test('repositório de profissionais não seleciona senhas e usa parâmetros', async () => {
  const consultas = [];
  const repository = criarRepositorios({
    query: async (sql, values) => {
      consultas.push({ sql, values });
      return { rows: [{
          id_profissional: 1,
          nome_completo: 'Profissional',
          cargo: 'Enfermeiro',
          email: 'enfermeiro@example.test',
          ativo: true
        }] };
    }
  });
  const encontrado = await repository.buscarProfissionalPorId(1);
  assert.deepEqual(consultas[0].values, [1]);
  assert.match(consultas[0].sql, /WHERE id_profissional = \$1/);
  assert.doesNotMatch(consultas[0].sql, /\bsenha\b/);
  assert.equal(Object.hasOwn(encontrado, 'senha'), false);

  // O email entra como parâmetro ($1), nunca colado no SQL.
  const ataque = "enfermeiro' OR 1=1 --";
  assert.equal(await repository.autenticar(ataque, 'qualquer'), null);
  assert.ok(consultas.every(({ sql }) => !sql.includes(ataque)));
});

test('criação persiste paciente e recepcionista na mesma transação sem prontuário', async () => {
  const statements = [];
  const client = {
    async query(sql) {
      statements.push(sql.trim().split(/\s+/).slice(0, 4).join(' '));
      if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(sql)) return { rows: [] };
      if (sql.includes('INSERT INTO paciente')) return { rows: [{ id_paciente: 7 }] };
      if (sql.includes('SELECT id_profissional FROM profissional')) {
        return { rows: [{ id_profissional: 9 }] };
      }
      if (sql.includes('INSERT INTO atendimento')) return { rows: [{ id_atendimento: 42 }] };
      if (sql.includes('UPDATE atendimento SET numero_atendimento')) return { rowCount: 1 };
      if (sql.includes('FROM atendimento a')) {
        return { rows: [{
          id_atendimento: 42,
          numero_atendimento: 'AT0042',
          nome_completo: 'Paciente Teste',
          cpf: '123.456.789-00',
          data_nascimento: '1990-05-10',
          sexo: 'F',
          data_hora_chegada: '2026-10-05T10:00:00.000Z',
          status: 'AGUARDANDO_TRIAGEM'
        }] };
      }
      throw new Error(`SQL inesperado no teste: ${sql}`);
    },
    release() {}
  };
  const repository = criarRepositorios({
    connect: async () => client,
    query: async () => { throw new Error('A transação não deve usar o pool diretamente'); }
  });
  const saved = await repository.criarAtendimento({
    nome: 'Paciente Teste',
    cpf: '123.456.789-00',
    nascimento: '1990-05-10',
    sexo: 'F',
    rg: '123456',
    mae: 'Mãe Teste'
  }, 9);

  assert.equal(saved.id, 'AT0042');
  assert.equal(saved.dbId, 42);
  assert.equal(saved.status, 'aguardando-triagem');
  assert.equal(statements[0], 'BEGIN');
  assert.equal(statements.at(-1), 'COMMIT');
  assert.ok(statements.every((sql) => !sql.includes('prontuario')));
});

test('falhas em transações executam rollback e liberam a conexão', async () => {
  const events = [];
  const pool = {
    connect: async () => ({
      query: async (sql) => events.push(sql),
      release: () => events.push('RELEASE')
    })
  };
  const falha = dadosInvalidos('Dados inválidos');
  await assert.rejects(emTransacao(pool, async (cliente) => {
    await cliente.query('INSERT INTO paciente DEFAULT VALUES');
    throw falha;
  }), (erro) => erro === falha);
  assert.deepEqual(events, ['BEGIN', 'INSERT INTO paciente DEFAULT VALUES', 'ROLLBACK', 'RELEASE']);

  // Dado inválido é recusado antes mesmo de abrir a transação.
  const repository = criarRepositorios({ connect: async () => { throw new Error('não deveria conectar'); } });
  await assert.rejects(repository.criarAtendimento({ nome: 'Incompleto' }, 1), { status: 400 });
});

test('API traduz erros do banco e da aplicação e não expõe rotas genéricas de tabela', async () => {
  const repository = makeRepository();
  const app = createApp(repository);
  await withServer(app, async (baseUrl) => {
    const fetch = await authenticatedFetch(baseUrl);
    for (const resource of ['pacientes', 'profissionais', 'triagens', 'atendimentos-medicos', 'prontuarios']) {
      assert.equal((await fetch(`${baseUrl}/${resource}`)).status, 404, resource);
      assert.equal((await fetch(`${baseUrl}/${resource}/999`)).status, 404, resource);
    }
    const doPostgres = (code) => Object.assign(new Error('Falha do banco'), { code });
    for (const [erro, status] of [
      [doPostgres('23505'), 409], [doPostgres('23503'), 409], [doPostgres('23001'), 409],
      [doPostgres('23502'), 400], [doPostgres('23514'), 400], [doPostgres('22P02'), 400],
      [doPostgres('22007'), 400], [doPostgres('22001'), 400],
      [dadosInvalidos('Dados inválidos'), 400], [proibido('Sem acesso'), 403]
    ]) {
      repository.criarAtendimento = async () => { throw erro; };
      const response = await fetch(`${baseUrl}/atendimentos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}'
      });
      assert.equal(response.status, status, erro.code || erro.message);
      assert.equal(typeof (await response.json()).erro, 'string');
    }
  });
});

test('cancelamento é bloqueado para atendimentos finalizados e 404 para inexistentes', async () => {
  const statuses = { AT0001: 'FINALIZADO', AT0002: 'AGUARDANDO_MEDICO' };
  const repository = criarRepositorios({
    query: async (sql, [codigo]) => {
      if (sql.startsWith('UPDATE')) {
        const ok = codigo in statuses && statuses[codigo] !== 'FINALIZADO';
        return { rowCount: ok ? 1 : 0 };
      }
      return { rows: codigo in statuses ? [{ status: statuses[codigo] }] : [] };
    }
  });
  assert.equal(await repository.cancelarAtendimento('AT0002'), true);
  assert.equal(await repository.cancelarAtendimento('AT9999'), false);
  await assert.rejects(repository.cancelarAtendimento('AT0001'), { status: 400 });
});

test('triagem aceita temperatura com vírgula e rejeita valor inválido com mensagem clara', async () => {
  let triageValues;
  const existing = {
    id_atendimento: 5, numero_atendimento: 'AT0005', nome_completo: 'P', cpf: '1', rg: '1',
    nome_mae: 'M', data_nascimento: '2000-01-01', sexo: 'F', status: 'AGUARDANDO_TRIAGEM'
  };
  const client = {
    async query(sql, values) {
      if (sql.includes('FROM atendimento a')) return { rows: [existing] };
      if (sql.includes('INSERT INTO paciente')) return { rows: [{ id_paciente: 1 }] };
      if (sql.includes('SELECT id_profissional')) return { rows: [{ id_profissional: 2 }] };
      if (sql.includes('INSERT INTO triagem')) triageValues = values;
      return { rows: [{ id_atendimento: 5 }], rowCount: 1 };
    },
    release() {}
  };
  const repository = criarRepositorios({ connect: async () => client });
  const triagem = { pa: '120/80 mmHg', bpm: 80, queixas: 'Dor', classificacao: 'verde' };
  await repository.registrarTriagem(
    'AT0005', { status: 'aguardando-medico', triagem: { ...triagem, temp: '36,5' } }, 2
  );
  assert.equal(triageValues[3], 36.5);
  await assert.rejects(
    repository.registrarTriagem(
      'AT0005', { status: 'aguardando-medico', triagem: { ...triagem, temp: '36,5°' } }, 2
    ),
    { status: 400, message: /Temperatura inválida/ }
  );
});
