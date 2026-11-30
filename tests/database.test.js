import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { createApp } from '../services/app.js';
import { criarRepositorios } from '../services/repositories/index.js';
import { garantirBancoTeste } from './helpers/ambiente.js';

test('PostgreSQL: cadastro, login, permissões e fluxo completo por cargo', {
  skip: !process.env.API_TEST_DB_PORT
}, async () => {
  const schema = `api_test_${Date.now()}`;
  const config = {
    host: '127.0.0.1', port: Number(process.env.API_TEST_DB_PORT),
    user: process.env.API_TEST_DB_USER || 'postgres',
    password: process.env.API_TEST_DB_PASSWORD || '',
    database: 'api_schema_test', connectionTimeoutMillis: 5000
  };
  const admin = new pg.Client(config);
  const pool = new pg.Pool({ ...config, options: `-c search_path=${schema}` });
  let server;
  await garantirBancoTeste(); // o banco api_schema_test pode ainda não existir
  await admin.connect();
  try {
    await admin.query(`CREATE SCHEMA ${schema}`);
    await pool.query(await readFile(new URL('../database/schema.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../database/insert.sql', import.meta.url), 'utf8'));
    server = createApp(criarRepositorios(pool)).listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    let cookie = '';
    async function request(path, method = 'GET', body, expected = 200) {
      const response = await fetch(`${base}${path}`, {
        method,
        headers: { Cookie: cookie, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined
      });
      const result = response.status === 204 ? null : await response.json();
      assert.equal(response.status, expected, JSON.stringify(result));
      if (path === '/auth/login' && response.ok) cookie = response.headers.get('set-cookie').split(';')[0];
      return result?.dados;
    }
    // Rotas que não existem mais: o Express responde 404 (sem JSON).
    async function rotaInexistente(path, method = 'GET', body) {
      const response = await fetch(`${base}${path}`, {
        method,
        headers: { Cookie: cookie, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined
      });
      await response.arrayBuffer();
      assert.equal(response.status, 404, `${method} ${path}`);
    }
    async function login(email) {
      return request('/auth/login', 'POST', { email, senha: '123456' });
    }
    await request('/health');
    await request('/atendimentos', 'GET', null, 401);
    await request('/auth/login', 'POST', { email: 'recepcao@hospital.com', senha: 'errada' }, 401);
    const registration = {
      nome_completo: 'Profissional Teste', cpf: '777.777.777-77', cargo: 'Medico',
      registro_conselho: 'CRM77777', email: 'TESTE@example.test', senha: 'senha-apenas-de-teste', ativo: false
    };
    await request('/auth/cadastro', 'POST', { ...registration, registro_conselho: '' }, 400);
    await request('/auth/cadastro', 'POST', { ...registration, senha: 'curta' }, 400);
    await request('/auth/cadastro', 'POST', { ...registration, cargo: 'Admin' }, 400);
    const registered = await request('/auth/cadastro', 'POST', registration, 201);
    assert.equal(registered.ativo, true);
    assert.equal(registered.email, 'teste@example.test');
    assert.equal(Object.hasOwn(registered, 'senha'), false);
    await request('/auth/cadastro', 'POST', registration, 409);
    assert.match((await pool.query('SELECT senha FROM profissional WHERE id_profissional = $1',
      [registered.id_profissional])).rows[0].senha, /^scrypt\$/);
    await request('/auth/login', 'POST', { email: 'teste@example.test', senha: registration.senha });
    assert.equal((await request('/auth/me')).cargo, 'Medico');
    await pool.query('UPDATE profissional SET ativo = FALSE WHERE id_profissional = $1', [registered.id_profissional]);
    await request('/auth/me', 'GET', null, 401);
    await request('/auth/login', 'POST', { email: 'teste@example.test', senha: registration.senha }, 401);
    await login('recepcao@hospital.com');
    assert.match((await pool.query('SELECT senha FROM profissional WHERE id_profissional = 1')).rows[0].senha, /^scrypt\$/);
    // A segunda autenticação usa o hash, inclusive para a senha legada de seis caracteres.
    await login('recepcao@hospital.com');
    await rotaInexistente('/profissionais');
    await rotaInexistente('/profissionais/2');
    await rotaInexistente('/profissionais/1', 'PUT', { cargo: 'Medico' });
    await rotaInexistente('/triagens');
    await rotaInexistente('/atendimentos-medicos', 'POST', { id_atendimento: 1 });
    assert.equal((await pool.query('SELECT cargo FROM profissional WHERE id_profissional = 1')).rows[0].cargo,
      'Recepcionista');
    const seeded = await request('/atendimentos/AT0001');
    assert.equal(seeded.triagem.classificacao, 'verde');

    const patient = {
      nome_completo: 'Paciente Teste', cpf: '999.999.999-99', rg: '99999',
      nome_mae: 'Mae Teste', data_nascimento: '2000-01-02', sexo: 'F'
    };
    // Sem a rota genérica /pacientes, a unicidade do CPF é conferida direto no banco.
    await rotaInexistente('/pacientes', 'POST', patient);
    const colunas = Object.keys(patient);
    const inserirPaciente = () => pool.query(
      `INSERT INTO paciente (${colunas.join(', ')}) VALUES (${colunas.map((_, i) => `$${i + 1}`).join(', ')})`,
      Object.values(patient)
    );
    await inserirPaciente();
    await assert.rejects(inserirPaciente(), { code: '23505' });
    await pool.query('DELETE FROM paciente WHERE cpf = $1', [patient.cpf]);
    const data = {
      nome: 'Paciente Fluxo', cpf: '888.888.888-88', rg: '88888',
      mae: 'Mae Fluxo', nascimento: '1995-03-04', sexo: 'M'
    };
    await request('/atendimentos', 'POST', { ...data, rg: '' }, 400);
    await request('/atendimentos', 'POST', { ...data, id_profissional: 2 }, 403);
    const created = await request('/atendimentos', 'POST', data, 201);
    const path = `/atendimentos/${created.id}`;
    assert.equal((await pool.query('SELECT id_recepcionista FROM atendimento WHERE id_atendimento = $1',
      [created.dbId])).rows[0].id_recepcionista, 1);
    const concurrent = await Promise.all(Array.from({ length: 4 }, () => request('/atendimentos', 'POST', data, 201)));
    assert.equal(new Set(concurrent.map((item) => item.id)).size, concurrent.length);
    assert.equal((await pool.query('SELECT COUNT(*)::int AS n FROM paciente WHERE cpf = $1', [data.cpf])).rows[0].n, 1);
    await request(path, 'PUT', { status: 'confirmado', medico: {} }, 403);
    await request(path, 'PUT', { telefone: '5555' });
    await login('medico@hospital.com');
    await request(path, 'PUT', { status: 'confirmado', medico: { medicacoes: 'Teste' } }, 400);
    await request('/atendimentos', 'POST', data, 403);
    await rotaInexistente('/pacientes');
    await login('enfermagem@hospital.com');
    await request(path, 'PUT', { nome: 'Não permitido' }, 403);
    await request(path, 'DELETE', null, 403);
    await request(path, 'PUT', {
      status: 'aguardando-medico', triagem: { queixas: 'Dor', classificacao: 'invalida' }
    }, 400);
    assert.equal((await request(path)).status, 'aguardando-triagem');
    const tempInvalida = await fetch(`${base}${path}`, {
      method: 'PUT', headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'aguardando-medico', triagem: { temp: 'abc', queixas: 'Dor', classificacao: 'amarelo' } })
    });
    assert.equal(tempInvalida.status, 400);
    assert.match((await tempInvalida.json()).erro, /Temperatura inválida/);
    await request(path, 'PUT', {
      status: 'aguardando-medico',
      triagem: { pa: '120/80 mmHg', temp: '36,5', bpm: 80, queixas: 'Dor', classificacao: 'amarelo', id_profissional: 3 }
    });
    const triado = await request(path);
    assert.equal(triado.triagem.id_profissional, 2);
    assert.equal(triado.triagem.pa, '120/80 mmHg');
    assert.equal(Number(triado.triagem.temp), 36.5);
    await request(path, 'PUT', { status: 'confirmado', medico: {} }, 403);
    // Recepção ainda pode alterar enquanto o médico não confirmou.
    await login('recepcao@hospital.com');
    assert.equal((await request(path, 'PUT', { telefone: '6666' })).status, 'aguardando-medico');
    await login('medico@hospital.com');
    await request(path, 'PUT', {
      status: 'confirmado',
      medico: { medicacoes: 'Medicacao teste', diagnostico: 'Diagnostico', observacoes: 'Alta', id_profissional: 1 }
    });
    const finished = await request(path);
    assert.equal(finished.status, 'confirmado');
    assert.equal(finished.medico.id_profissional, 3);
    assert.ok((await pool.query('SELECT data_hora_fim FROM atendimento_medico WHERE id_atendimento = $1',
      [created.dbId])).rows[0].data_hora_fim);
    await request(path, 'PUT', { status: 'em-atendimento', medico: {} }, 400);
    await login('recepcao@hospital.com');
    await request(path, 'PUT', { telefone: '7777' }, 400);
    await request(path, 'DELETE', null, 400);
    assert.equal((await request(path)).status, 'confirmado');
    await request('/atendimentos/AT9999', 'DELETE', null, 404);
    const cancelPath = `/atendimentos/${concurrent[0].id}`;
    await request(cancelPath, 'DELETE', null, 204);
    assert.equal((await request(cancelPath)).status, 'cancelado');
    await rotaInexistente('/pacientes/1', 'DELETE');
    // ON DELETE RESTRICT: paciente com atendimento não é apagado (23001 no PG 18, 23503 antes).
    await assert.rejects(pool.query('DELETE FROM paciente WHERE id_paciente = 1'),
      (erro) => ['23001', '23503'].includes(erro.code));
    const oldCookie = cookie;
    await request('/auth/logout', 'POST', null, 204);
    await request('/auth/me', 'GET', null, 401);
    cookie = oldCookie;
    await request('/atendimentos', 'GET', null, 401);
  } finally {
    if (server) {
      server.closeAllConnections();
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
    await pool.end();
    await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await admin.end();
  }
});
