-- WIP #265 D4: admin Mint code did nothing. Cause (read from 0018 + Slog's live checks, 2026-12-01):
-- public.admin_create_redemption_code is SECURITY DEFINER with search_path = public and called
-- gen_random_bytes()/digest() unqualified. pgcrypto lives in schema `extensions` on Supabase, so
-- neither resolves from search_path = public (expected SQLSTATE 42883, function does not exist).
-- Fix: schema-qualify both calls (the pattern 0028 already uses for extensions.hmac / gen_random_bytes).
-- Body otherwise identical to 0018: same signature, same admin check, same return, search_path stays public.
-- APPLIED 2026-12-01; the gate note that follows is history. Gated step: Holly review (security definer change) + Robert sign-off,
-- then the gated migration runner (Skills/applying-supabase-migration). Idempotent (create or replace).

create extension if not exists pgcrypto with schema extensions;

create or replace function public.admin_create_redemption_code(
  p_product text, p_expires timestamptz default null, p_max_uses int default 1
) returns text language plpgsql security definer set search_path = public as $$
declare
  v_alphabet text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; -- Crockford32, ambiguous glyphs removed
  v_plain text := '';
  v_bytes bytea;
  v_i int;
begin
  if not public.is_admin() then
    raise exception 'admin only';
  end if;

  v_bytes := extensions.gen_random_bytes(8);
  for v_i in 0..7 loop
    v_plain := v_plain || substr(v_alphabet, (get_byte(v_bytes, v_i) % 32) + 1, 1);
  end loop;
  v_plain := 'AL-' || substr(v_plain, 1, 4) || '-' || substr(v_plain, 5, 4);

  insert into public.redemption_codes (code_hash, code_hint, product_code, expires_at, max_uses, created_by)
  values (
    encode(extensions.digest(v_plain, 'sha256'), 'hex'),
    right(v_plain, 4),
    p_product, p_expires, p_max_uses, auth.uid()
  );

  return v_plain; -- plaintext returned exactly once -- only code_hash/code_hint are ever stored
end $$;

-- Re-assert the 0035 grants (create or replace keeps ACLs; stated so the file is self-contained).
revoke execute on function public.admin_create_redemption_code(text, timestamptz, integer) from public, anon;
grant execute on function public.admin_create_redemption_code(text, timestamptz, integer) to authenticated, service_role;
