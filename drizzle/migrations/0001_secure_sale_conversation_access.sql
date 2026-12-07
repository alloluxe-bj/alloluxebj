CREATE OR REPLACE FUNCTION public.is_conversation_member(_conv uuid, _user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT EXISTS (
  SELECT 1 FROM public.conversation_participants p JOIN public.conversations c ON c.id=p.conversation_id
  WHERE p.conversation_id=_conv AND p.user_id=_user
  AND (c.sale_id IS NULL OR EXISTS (
   SELECT 1 FROM public.sales s WHERE s.id=c.sale_id AND (
    public.has_role(_user,'admin') OR public.has_role(_user,'supervisor')
    OR (public.has_role(_user,'assistant') AND COALESCE(s.assistant_id,s.created_by)=_user)
    OR (public.has_role(_user,'delivery') AND s.assigned_to=_user)
   )
  ))
 );
$$;