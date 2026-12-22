-- WIP #321 DEF183: a refused licence-code redemption must leave an audit row.
-- redeem_code_tx (0023) inserts a 'redeem_failed' row and then raises, so the insert rolls back with it.
-- Fix: the redeem-code edge function calls this function in its own transaction after a refusal.
-- redeem_code_tx is unchanged, so the currently deployed redeem-code keeps working after this is applied.
-- Gated step: Holly review + Robert's named go. Additive: no existing row or object changes.
-- Order: apply this BEFORE deploying redeem-code.
--
-- Never pass the submitted code, its hash or its hint: the reason is one of a fixed list and nothing else is kept.

create or replace function public.log_redeem_failure(p_user uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_reason is null or p_reason not in ('malformed', 'invalid', 'expired', 'exhausted') then
    raise exception 'unknown redeem failure reason' using errcode = '22023';
  end if;
  insert into public.licence_audit (actor, action, via, details)
  values (p_user, 'redeem_failed', 'redeem_code', jsonb_build_object('reason', p_reason));
end $$;

revoke execute on function public.log_redeem_failure(uuid, text) from public, anon, authenticated;
grant execute on function public.log_redeem_failure(uuid, text) to service_role;

do $$
begin
  if has_function_privilege('anon', 'public.log_redeem_failure(uuid, text)', 'execute')
     or has_function_privilege('authenticated', 'public.log_redeem_failure(uuid, text)', 'execute')
     or not has_function_privilege('service_role', 'public.log_redeem_failure(uuid, text)', 'execute') then
    raise exception '0053 post-condition: log_redeem_failure ACL wrong - aborted';
  end if;
end $$;
