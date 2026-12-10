'use server';

import { z } from 'zod';

const LoginSchema = z.object({ email: z.string().email() });
const ProfileSchema = z.object({ displayName: z.string().min(2) });
const ArchiveSchema = z.object({ id: z.string().uuid() });

async function verifySession(): Promise<{ userId: string } | null> {
  return { userId: 'u-1' };
}

export async function loginAction(raw: unknown) {
  const parsed = LoginSchema.safeParse(raw);
  if (!parsed.success) return { ok: false };
  return { ok: true, email: parsed.data.email };
}

export async function updateProfile(raw: unknown) {
  const session = await verifySession();
  if (!session) throw new Error('401');
  const parsed = ProfileSchema.parse(raw);
  return { userId: session.userId, displayName: parsed.displayName };
}

export async function archiveNote({ id }: { id: string }) {
  const session = await verifySession();
  if (!session) throw new Error('401');
  const parsed = ArchiveSchema.parse({ id });
  return { archived: true, id: parsed.id, actor: session.userId };
}
