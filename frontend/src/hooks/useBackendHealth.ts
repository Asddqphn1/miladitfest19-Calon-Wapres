import { useCallback, useEffect } from 'react';
import { toast } from 'sonner';
import { useAppStore } from '@/stores/useAppStore';

export function useBackendHealth(autoCheck = true) {
  const backendHealth = useAppStore((state) => state.backendHealth);
  const isCheckingHealth = useAppStore((state) => state.isCheckingHealth);
  const checkHealth = useAppStore((state) => state.checkHealth);

  useEffect(() => {
    if (autoCheck && !backendHealth) {
      void checkHealth();
    }
  }, [autoCheck, backendHealth, checkHealth]);

  const refreshHealth = useCallback(
    async (showToast = true) => {
      const result = await checkHealth();
      if (!showToast) return result;

      if (result.ok) {
        toast.success(`FastAPI /health merespons ${result.httpStatus} OK (${result.latencyMs} ms)`);
      } else {
        toast.error(result.error ?? 'Gagal terhubung ke FastAPI /health');
      }
      return result;
    },
    [checkHealth],
  );

  return {
    backendHealth,
    isCheckingHealth,
    refreshHealth,
  };
}
