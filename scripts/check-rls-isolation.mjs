#!/usr/bin/env node
// Prueba de aislamiento entre usuarios (RLS).
//
// Usar SOLO contra un proyecto de prueba, con dos cuentas de prueba que ya tengan
// algún dato cargado (por ejemplo, la entidad Personal que se crea al registrarse).
// No imprime montos, descripciones ni credenciales: solo conteos y resultados.
//
// Variables:
//   SUPABASE_URL, SUPABASE_ANON_KEY
//   USER_A_EMAIL, USER_A_PASSWORD, USER_B_EMAIL, USER_B_PASSWORD
//   ALLOW_WRITE_PROBES=1  (opcional) intenta además UPDATE y DELETE cruzados.
//                         Con RLS bien configurado no modifican nada.
//
// Uso: node scripts/check-rls-isolation.mjs

import { createClient } from "@supabase/supabase-js";

const TABLES = ["entities", "accounts", "categories", "movements"];
const env = (k) => {
  const v = process.env[k];
  if (!v) {
    console.error(`Falta la variable ${k}`);
    process.exit(2);
  }
  return v;
};

const url = env("SUPABASE_URL");
const anonKey = env("SUPABASE_ANON_KEY");
const writeProbes = process.env.ALLOW_WRITE_PROBES === "1";

const client = () =>
  createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });

async function signedIn(email, password) {
  const c = client();
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`No se pudo iniciar sesión con ${email.replace(/(.).*@/, "$1***@")}`);
  return c;
}

let failures = 0;
const check = (ok, msg) => {
  console.log(`${ok ? "OK  " : "FALLA"} ${msg}`);
  if (!ok) failures++;
};

// 1. Anónimo no ve nada.
const anon = client();
for (const t of TABLES) {
  const { count, error } = await anon.from(t).select("id", { count: "exact", head: true });
  check(!error ? (count ?? 0) === 0 : true, `anon no lee ${t} (filas visibles: ${count ?? 0})`);
}

// 2. B no ve, edita ni borra datos de A.
const a = await signedIn(env("USER_A_EMAIL"), env("USER_A_PASSWORD"));
const b = await signedIn(env("USER_B_EMAIL"), env("USER_B_PASSWORD"));

for (const t of TABLES) {
  const { data: rowsA, error } = await a.from(t).select("id").limit(20);
  if (error) {
    check(false, `A puede leer sus propias filas de ${t} (${error.message})`);
    continue;
  }
  if (!rowsA.length) {
    console.log(`--   ${t}: A no tiene filas; cargá algún dato para probar esta tabla`);
    continue;
  }
  const ids = rowsA.map((r) => r.id);

  const { data: seenByB } = await b.from(t).select("id").in("id", ids);
  check((seenByB ?? []).length === 0, `B no lee filas de A en ${t}`);

  if (writeProbes) {
    const { data: upd } = await b
      .from(t)
      .update({ updated_at: new Date().toISOString() })
      .in("id", ids)
      .select("id");
    check((upd ?? []).length === 0, `B no puede editar filas de A en ${t}`);

    const { data: del } = await b.from(t).delete().in("id", ids).select("id");
    check((del ?? []).length === 0, `B no puede borrar filas de A en ${t}`);
  }
}

// 3. B no puede insertar filas a nombre de A.
if (writeProbes) {
  const { data: userA } = await a.auth.getUser();
  const { error } = await b
    .from("entities")
    .insert({ name: "prueba-rls", type: "business", user_id: userA.user.id })
    .select("id");
  check(!!error, "B no puede crear filas con el user_id de A");
}

console.log(failures ? `\n${failures} comprobaciones fallaron` : "\nAislamiento OK");
process.exit(failures ? 1 : 0);
