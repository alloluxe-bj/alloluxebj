CREATE TABLE public.supplier_deductions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  amount integer NOT NULL CHECK (amount > 0),
  date date NOT NULL DEFAULT CURRENT_DATE,
  note text,
  created_by uuid NOT NULL,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX supplier_deductions_date_idx ON public.supplier_deductions (date DESC);
CREATE INDEX supplier_deductions_deleted_at_idx ON public.supplier_deductions (deleted_at);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.supplier_deductions TO authenticated;
GRANT ALL ON public.supplier_deductions TO service_role;

ALTER TABLE public.supplier_deductions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin manages supplier deductions" ON public.supplier_deductions
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));