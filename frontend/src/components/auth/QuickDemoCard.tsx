import { Loader2, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface QuickDemoCardProps {
  isLoading: boolean;
  disabled?: boolean;
  onDemoLogin: () => void;
}

export function QuickDemoCard({ isLoading, disabled = false, onDemoLogin }: QuickDemoCardProps) {
  return (
    <div className="rounded-2xl border border-teal-200 bg-teal-50/70 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-teal-900">
            <Sparkles className="h-4 w-4 text-teal-600" />
            Mode Demo Cepat
          </p>
          <p className="text-xs leading-relaxed text-teal-800/80">
            Masuk instan dengan 1 klik menggunakan akun demo tanpa mengisi formulir pendaftaran.
          </p>
        </div>
      </div>

      <Button
        type="button"
        variant="default"
        size="lg"
        className="mt-3 w-full"
        disabled={isLoading || disabled}
        onClick={onDemoLogin}
      >
        {isLoading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Menyiapkan Sesi Demo...
          </>
        ) : (
          <>
            <Sparkles className="h-4 w-4" />
            Quick Demo Login (1 Klik)
          </>
        )}
      </Button>
    </div>
  );
}
