-- Align the initial admin credential hash with its stored salt.
update public.tokopedia_admin_config
set pin_salt = '5fb123d92fc72b8271bf9d8518d5f278',
    pin_hash = '962afc98d7a36055479fd1db478a4c261475691a0e72083e6a43d992f0283afe',
    failed_attempts = 0,
    locked_until = null,
    updated_at = now()
where id = 1;
