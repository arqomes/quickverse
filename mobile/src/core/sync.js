// Sincronização com o QuickVerse do computador pela mesma rede Wi-Fi (sem internet nem conta).
//
// Emparelhamento: o QR das Configurações do QuickWord (ou o código "ip:porta chave") fica
// em settings.sync = { hosts, port, key, name, deviceId, lastHost, lastSync }.
// Sincronizar: envia os dados ao computador (POST /qv/sync), que faz a junção e devolve
// o estado completo; aqui grava-se esse estado. Pedidos pelo HTTP nativo do Android
// (CapacitorHttp), porque a página do app é https e o computador responde em http.

import { Capacitor, CapacitorHttp } from '@capacitor/core';
import * as data from './data';
import Sync from '../../../src/shared/utils/sync-merge';

const TIMEOUT_MS = 6000;
let running = null;
const listeners = new Set();

export const pairing = () => data.settings().sync || null;
export const isPaired = () => !!pairing()?.key;
export const parsePairing = (text) => Sync.parsePairing(text);
export function onSynced(listener) { listeners.add(listener); return () => listeners.delete(listener); }

function deviceName() {
  const m = /Android [\d.]+;\s*([^;)]+?)(?:\s+Build\/[^;)]*)?[;)]/.exec(navigator.userAgent || '');
  return m ? m[1].trim().slice(0, 60) : 'Android';
}

function deviceId() {
  const current = data.settings().syncDeviceId;
  if (current) return current;
  const id = data.uuid();
  data.setSettings({ syncDeviceId: id });
  return id;
}

async function request(method, url, key, body) {
  if (Capacitor.isNativePlatform()) {
    const response = await CapacitorHttp.request({
      method, url,
      headers: { 'Content-Type': 'application/json', 'X-QV-Key': key },
      data: body,
      connectTimeout: TIMEOUT_MS,
      readTimeout: 60000,
      responseType: 'json'
    });
    const json = typeof response.data === 'string' ? JSON.parse(response.data || '{}') : response.data;
    return { status: response.status, json };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), body ? 60000 : TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-QV-Key': key },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal
    });
    return { status: response.status, json: await response.json().catch(() => ({})) };
  } finally {
    clearTimeout(timer);
  }
}

/** Procura o computador nos endereços do QR (o último que respondeu primeiro) */
async function findHost(p) {
  const hosts = [...new Set([p.lastHost, ...(p.hosts || [])].filter(Boolean))];
  for (const host of hosts) {
    try {
      const { status, json } = await request('GET', `http://${host}:${p.port}/qv/hello`, p.key);
      if (status === 401) return { error: 'key' };
      if (status === 200 && json?.ok) return { host, name: json.name || p.name };
    } catch (error) {
      // segue para o próximo endereço
    }
  }
  return { error: 'unreachable' };
}

/**
 * Emparelha com o computador do QR/código: confirma que responde e faz a primeira sincronização.
 * Devolve { ok, reason?, changed? }.
 */
export async function pair(text) {
  const parsed = Sync.parsePairing(text);
  if (!parsed) return { ok: false, reason: 'invalid' };
  const found = await findHost(parsed);
  if (found.error) return { ok: false, reason: found.error };
  data.setSettings({ sync: { ...parsed, name: found.name || parsed.name, lastHost: found.host, lastSync: null } });
  return syncNow();
}

export function unpair() {
  data.setSettings({ sync: null });
}

/**
 * Sincroniza agora. Devolve { ok, reason?, changed } (changed = itens que mudaram neste celular).
 * reason: 'unpaired' | 'unreachable' | 'key' | 'busy' | 'failed'
 */
export function syncNow() {
  if (running) return running;
  running = (async () => {
    const p = pairing();
    if (!p?.key) return { ok: false, reason: 'unpaired' };
    const found = await findHost(p);
    if (found.error) return { ok: false, reason: found.error };
    await data.flush();
    const packet = Sync.packet({ id: deviceId(), name: deviceName(), platform: 'android' }, data.syncSnapshot());
    let result;
    try {
      result = await request('POST', `http://${found.host}:${p.port}/qv/sync`, p.key, packet);
    } catch (error) {
      return { ok: false, reason: 'unreachable' };
    }
    if (result.status === 401) return { ok: false, reason: 'key' };
    if (result.status === 409) return { ok: false, reason: 'busy' };
    if (result.status !== 200 || !result.json?.ok || !result.json.data) return { ok: false, reason: 'failed' };
    const changed = Number(result.json.changedRemote) || 0;
    if (changed) data.applySync(result.json.data);
    data.setSettings({ sync: { ...pairing(), lastHost: found.host, name: result.json.name || p.name, lastSync: new Date().toISOString() } });
    await data.flush();
    const outcome = { ok: true, changed, sent: Number(result.json.changedHere) || 0 };
    listeners.forEach((listener) => listener(outcome));
    return outcome;
  })().finally(() => { running = null; });
  return running;
}

/** Sincronização automática (ao abrir e ao voltar ao app), no máximo a cada 2 minutos e em silêncio */
let lastAuto = 0;
export function autoSync() {
  if (!isPaired() || Date.now() - lastAuto < 2 * 60 * 1000) return;
  lastAuto = Date.now();
  syncNow().catch(() => {});
}

export const REASONS = {
  invalid: 'Código não reconhecido. Confira o QR ou o código mostrado no computador.',
  unreachable: 'Não encontrei o computador. Confirme que os dois estão na mesma rede Wi-Fi e que o QuickVerse está aberto lá.',
  key: 'O computador recusou o código. Gere e leia o QR de novo.',
  busy: 'O computador está ocupado; tente de novo daqui a pouco.',
  failed: 'A sincronização falhou. Tente de novo.',
  unpaired: 'Este celular ainda não está ligado a um computador.'
};
