import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// A build that takes real money (VITE_API_URL for Stripe, or RevenueCat keys for the stores) must name the
// seller: the terms and privacy policy print these details, and a store review rejects placeholders.
const SELLER = ['VITE_OPERATOR_NAME', 'VITE_OPERATOR_ADDRESS', 'VITE_OPERATOR_EMAIL'];

// base './' so the same build runs from a web root, a sub-path and inside Capacitor (capacitor://localhost)
export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const paid = !!env.VITE_API_URL || [env.VITE_RC_IOS_KEY, env.VITE_RC_ANDROID_KEY].some((k) => k && !k.includes('REPLACE_ME'));
  const missing = SELLER.filter((k) => !env[k]?.trim());
  if (command === 'build' && paid && missing.length)
    throw new Error(`Płatności są włączone, ale brakuje danych sprzedawcy do regulaminu: ${missing.join(', ')} (zobacz .env.example).`);
  return {
    base: './',
    plugins: [react()],
    build: { target: 'es2021', chunkSizeWarningLimit: 900 },
    test: { environment: 'node', include: ['tests/**/*.test.ts'] },
  } as any;
});
