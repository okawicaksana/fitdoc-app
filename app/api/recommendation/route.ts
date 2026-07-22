import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getAIRecommendation, type RecommendationInput } from '@/lib/adaptive-engine';

export async function POST(request: Request) {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json();
  const fatigueLevel = body.fatigueLevel as RecommendationInput['fatigueLevel'];
  const availableDaysCount = body.availableDaysCount as RecommendationInput['availableDaysCount'];

  if (!fatigueLevel || !availableDaysCount) {
    return NextResponse.json({ error: 'Missing fatigueLevel or availableDaysCount' }, { status: 400 });
  }

  // Adherence is computed server-side from real data, never trusted from the client.
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

  const { data: recentSessions } = await supabase
    .from('workout_sessions')
    .select('completed')
    .eq('user_id', user.id)
    .gte('date', sevenDaysAgo.toISOString().slice(0, 10));

  const { data: profile } = await supabase
    .from('users_profile')
    .select('target_physique')
    .eq('user_id', user.id)
    .maybeSingle();

  const input: RecommendationInput = {
    fatigueLevel,
    availableDaysCount,
    targetPhysique: profile?.target_physique ?? 'recomp',
    recentSessionsCompleted: (recentSessions ?? []).filter((s) => s.completed).length,
    recentSessionsPlanned: (recentSessions ?? []).length,
  };

  const result = await getAIRecommendation(input, process.env.GEMINI_API_KEY);

  return NextResponse.json(result);
}
