-- DevGTM Jobs: confirm_subscription(uuid) and unsubscribe(uuid) are not used by the app (email alerts are on the ROADMAP, not built).
-- Nothing should be able to call them over /rest/v1/rpc until alerts exist. Revoke EXECUTE from anon and signed-in users.
-- When alerts are built, a migration must GRANT EXECUTE on both again (docs/ROADMAP.md, section 1). Additive, safe to re-run.
revoke execute on function public.confirm_subscription(uuid) from public, anon, authenticated;
revoke execute on function public.unsubscribe(uuid)          from public, anon, authenticated;
