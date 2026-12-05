-- Optional sample catalogue. Run AFTER 0002. Staff need real user accounts first:
-- 1) create the staff user via /signup, 2) run the two lines at the bottom with their email.
insert into public.salon_services (name, description, duration_min, price) values
  ('Signature Haircut', 'Consultation, wash, cut and style.', 60, 1200),
  ('Beard Trim & Shape', 'Precision shaping with hot towel finish.', 30, 600),
  ('Braiding', 'Knotless braids, cornrows or custom styles.', 180, 2500),
  ('Deep Conditioning', 'Repair and restore for dry or damaged hair.', 60, 1800),
  ('Glow Facial', 'Cleanse, exfoliate, mask and moisturise.', 60, 2000);

-- Make someone a stylist (replace the email):
--   update public.profiles set role = 'staff' where email = 'STYLIST@EXAMPLE.COM';
--   insert into public.staff_profiles (user_id) select id from public.profiles where email = 'STYLIST@EXAMPLE.COM';
--   insert into public.staff_services select sp.user_id, s.id from public.staff_profiles sp, public.salon_services s;
--   insert into public.staff_hours select sp.user_id, d, '09:00', '18:00' from public.staff_profiles sp, generate_series(1,6) d;
