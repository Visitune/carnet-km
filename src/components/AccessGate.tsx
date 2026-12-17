import React, { useState } from 'react';
import { Car, Loader2, Lock, ShieldCheck } from 'lucide-react';
import { unlockWithCode } from '../lib/accessControl';

interface AccessGateProps {
  onUnlock: () => void;
}

export const AccessGate: React.FC<AccessGateProps> = ({ onUnlock }) => {
  const [code, setCode] = useState('');
  const [isChecking, setIsChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) {
      setError('Veuillez saisir le code d’accès.');
      return;
    }
    setIsChecking(true);
    setError(null);
    const ok = await unlockWithCode(code);
    setIsChecking(false);
    if (ok) {
      onUnlock();
    } else {
      setError('Code incorrect.');
      setCode('');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-3">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-blue-700 flex items-center justify-center shadow-lg">
            <Car className="w-7 h-7 text-white" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Carnet Km</h1>
          <p className="text-sm text-slate-600">
            Application privée de suivi kilométrique. Saisissez le code d’accès fourni par
            l’administrateur pour continuer.
          </p>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-sm"
        >
          <div>
            <label
              htmlFor="access-code"
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5"
            >
              <Lock className="w-3.5 h-3.5" />
              Code d’accès
            </label>
            <input
              id="access-code"
              type="password"
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                setError(null);
              }}
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              placeholder="Code d’accès"
              className="w-full min-h-[48px] px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 tracking-widest focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={isChecking || !code.trim()}
            className="w-full min-h-[48px] rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
          >
            {isChecking ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ShieldCheck className="w-4 h-4" />
            )}
            {isChecking ? 'Vérification...' : 'Déverrouiller'}
          </button>
        </form>

        <p className="text-center text-[11px] text-slate-400">
          Vos trajets et photos restent dans votre propre Google Drive et Google Sheet.
        </p>
      </div>
    </div>
  );
};
