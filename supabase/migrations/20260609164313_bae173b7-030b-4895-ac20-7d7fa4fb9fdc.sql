ALTER TYPE public.sale_status ADD VALUE IF NOT EXISTS 'discussion_delivery';
ALTER TYPE public.sale_status ADD VALUE IF NOT EXISTS 'issue_reported';
ALTER TYPE public.sale_status ADD VALUE IF NOT EXISTS 'in_delivery';
ALTER TYPE public.sale_status ADD VALUE IF NOT EXISTS 'ready_for_pickup';
ALTER TYPE public.sale_status ADD VALUE IF NOT EXISTS 'picked_up';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'supplier';