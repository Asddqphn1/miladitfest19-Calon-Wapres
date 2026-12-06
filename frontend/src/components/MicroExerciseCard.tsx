import {
  Armchair,
  Play,
  ShieldPlus,
  StretchHorizontal,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { ExerciseId } from '@/types';
import { estimateMetMinutes, type MicroExercise } from '@/utils/microExercise';

const EXERCISE_ICON: Record<ExerciseId, LucideIcon> = {
  'desk-mobility': Armchair,
  'lower-back-relief': StretchHorizontal,
  'energizer-cardio': Zap,
  'core-spine-stability': ShieldPlus,
};

interface MicroExerciseCardProps {
  exercise: MicroExercise;
  onStart: (exercise: MicroExercise) => void;
}

export function MicroExerciseCard({ exercise, onStart }: MicroExerciseCardProps) {
  const Icon = EXERCISE_ICON[exercise.id];

  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="pb-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
            <Icon className="h-5 w-5" />
          </div>
          <Badge variant="success">{exercise.met.toFixed(1)} MET</Badge>
        </div>
        <CardTitle className="pt-3 text-base">{exercise.name}</CardTitle>
        <CardDescription>{exercise.description}</CardDescription>
      </CardHeader>

      <CardContent className="mt-auto space-y-4">
        <dl className="grid grid-cols-2 gap-2">
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5">
            <dt className="text-[11px] font-medium text-slate-500">Durasi program</dt>
            <dd className="text-sm font-semibold tabular-nums text-slate-900">
              {exercise.durationMin} menit
            </dd>
          </div>
          <div className="rounded-xl border border-teal-100 bg-teal-50/70 p-2.5">
            <dt className="text-[11px] font-medium text-teal-700">Tambahan MET-menit</dt>
            <dd className="text-sm font-semibold tabular-nums text-teal-800">
              +{estimateMetMinutes(exercise.durationMin, exercise.met)}
            </dd>
          </div>
        </dl>

        <Button type="button" className="w-full" onClick={() => onStart(exercise)}>
          <Play className="h-4 w-4" />
          Mulai Latihan
        </Button>
      </CardContent>
    </Card>
  );
}
