
ALTER TABLE public.supplier_deductions
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'other',
  ADD COLUMN IF NOT EXISTS quantity integer,
  ADD COLUMN IF NOT EXISTS driver_phone text;

ALTER TABLE public.supplier_deductions
  DROP CONSTRAINT IF EXISTS supplier_deductions_kind_check;

ALTER TABLE public.supplier_deductions
  ADD CONSTRAINT supplier_deductions_kind_check
  CHECK (kind IN ('credit_purchase', 'driver_payment', 'other'));

ALTER TABLE public.supplier_deductions
  DROP CONSTRAINT IF EXISTS supplier_deductions_quantity_check;

ALTER TABLE public.supplier_deductions
  ADD CONSTRAINT supplier_deductions_quantity_check
  CHECK (quantity IS NULL OR quantity > 0);
