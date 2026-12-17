import React from 'react';
import { Camera, FileSpreadsheet, FolderOpen, MapPin } from 'lucide-react';

interface SignedOutLandingProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  notice: string | null;
}

export const SignedOutLanding: React.FC<SignedOutLandingProps> = ({
  onSignIn,
  isSigningIn,
  notice,
}) => {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center px-5 py-10">
      <div className="w-full max-w-md mx-auto bg-white border border-slate-200 rounded-3xl p-7 shadow-sm">
        <div className="mb-7">
          <p className="text-xs font-semibold tracking-wide text-blue-700 mb-2">
            Carnet kilométrique mobile
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight text-balance">
            Vos trajets et photos de compteur, rangés automatiquement.
          </h1>
          <p className="text-sm text-slate-600 mt-3 leading-relaxed">
            Connectez votre compte Google pour créer votre dossier Drive et votre feuille Google Sheets dédiés au suivi kilométrique.
          </p>
        </div>

        <div className="space-y-4 mb-8">
          <div className="flex items-start gap-3.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
              <MapPin className="w-4 h-4" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900">Missions géolocalisées</p>
              <p className="text-xs text-slate-600 mt-0.5">
                Trouvez instantanément l&apos;adresse client grâce à l&apos;autocomplétion et réutilisez vos missions.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
              <Camera className="w-4 h-4" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900">Lecture photo du compteur</p>
              <p className="text-xs text-slate-600 mt-0.5">
                Photographiez le tableau de bord au départ et à l&apos;arrivée, puis validez le chiffre lu.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
              <FolderOpen className="w-4 h-4" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900">Archivage Drive &amp; Google Sheets</p>
              <p className="text-xs text-slate-600 mt-0.5">
                Photos déposées dans Google Drive et distance calculée dans votre tableur.
              </p>
            </div>
          </div>
        </div>

        {notice && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 leading-relaxed"
          >
            {notice}
          </div>
        )}

        <button
          type="button"
          onClick={onSignIn}
          disabled={isSigningIn}
          className="gsi-material-button"
        >
          <div className="gsi-material-button-content-wrapper">
            <div className="gsi-material-button-icon">
              <svg
                version="1.1"
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 48 48"
                style={{ display: 'block' }}
              >
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
                <path fill="none" d="M0 0h48v48H0z" />
              </svg>
            </div>
            <span className="gsi-material-button-contents">
              {isSigningIn ? 'Connexion en cours...' : 'Se connecter avec Google'}
            </span>
          </div>
        </button>

        <div className="mt-4 flex items-center justify-center gap-2 text-xs text-slate-500">
          <FileSpreadsheet className="w-3.5 h-3.5 text-slate-400" />
          <span>Accès limité aux fichiers créés par cette application</span>
        </div>
      </div>
    </div>
  );
};
