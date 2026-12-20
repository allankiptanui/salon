REVOKE ALL ON FUNCTION private.get_independent_professional_public_profile(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.get_independent_professional_public_profile(uuid) FROM anon;
REVOKE ALL ON FUNCTION private.get_independent_professional_public_profile(uuid) FROM authenticated;
REVOKE ALL ON FUNCTION private.get_independent_professional_public_profile(uuid) FROM service_role;
