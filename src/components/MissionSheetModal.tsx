import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { AddressAutocompleteMap } from './AddressAutocompleteMap';
import type { Mission } from '../types';

export interface MissionDraftInput {
  id?: string;
  name: string;
  client: string;
  address: string;
  placeId: string;
  createdAt?: string;
  rowNumber?: number;
}

interface MissionSheetModalProps {
  open: boolean;
  editingMission: Mission | null;
  onClose: () => void;
  onSubmitDraft: (draft: MissionDraftInput) => void;
}

export const MissionSheetModal: React.FC<MissionSheetModalProps> = ({
  open,
  editingMission,
  onClose,
  onSubmitDraft,
}) => {
  const [name, setName] = useState('');
  const [client, setClient] = useState('');
  const [address, setAddress] = useState('');
  const [placeId, setPlaceId] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingMission) {
      setName(editingMission.name);
      setClient(editingMission.client);
      setAddress(editingMission.address);
      setPlaceId(editingMission.placeId);
    } else {
      setName('');
      setClient('');
      setAddress('');
      setPlaceId('');
    }
    setError(null);
  }, [open, editingMission]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanClient = client.trim();
    const cleanAddress = address.trim();

    if (!cleanName) {
      setError('Veuillez saisir un nom pour la mission.');
      return;
    }
    if (!cleanAddress) {
      setError('Veuillez saisir ou sélectionner une adresse.');
      return;
    }

    onSubmitDraft({
      id: editingMission?.id,
      name: cleanName,
      client: cleanClient || 'Client non précisé',
      address: cleanAddress,
      placeId,
      createdAt: editingMission?.createdAt,
      rowNumber: editingMission?.rowNumber,
    });
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mission-modal-title"
    >
      <div className="w-full sm:max-w-lg max-h-[92vh] bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 shadow-xl flex flex-col">
        <div className="px-5 pt-3 pb-3 border-b border-slate-100 shrink-0">
          <div className="w-10 h-1.5 bg-slate-200 rounded-full mx-auto mb-3 sm:hidden" />
          <div className="flex items-center justify-between gap-3">
            <h2 id="mission-modal-title" className="text-lg font-bold text-slate-900">
              {editingMission ? 'Modifier la mission' : 'Nouvelle mission'}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-5 py-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="mission-name"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Nom de la mission
              </label>
              <input
                id="mission-name"
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError(null);
                }}
                placeholder="Ex : Intervention site Lyon"
                className="w-full min-h-[48px] px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              />
            </div>

            <div>
              <label
                htmlFor="mission-client"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Client
              </label>
              <input
                id="mission-client"
                type="text"
                value={client}
                onChange={(e) => {
                  setClient(e.target.value);
                  setError(null);
                }}
                placeholder="Ex : Garage Moreau"
                className="w-full min-h-[48px] px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              />
            </div>
          </div>

          <AddressAutocompleteMap
            initialAddress={address}
            initialPlaceId={placeId}
            onAddressTextChange={(val) => {
              setAddress(val);
              setPlaceId('');
              setError(null);
            }}
            onSelectAddress={(res) => {
              setAddress(res.address);
              setPlaceId(res.placeId);
              setError(null);
            }}
          />

          {error && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {error}
            </p>
          )}

          <div className="pt-2 pb-2 flex flex-col-reverse sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:flex-1 min-h-[48px] px-4 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50 transition-colors"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="w-full sm:flex-1 min-h-[48px] px-4 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold transition-colors"
            >
              {editingMission ? 'Enregistrer les modifications' : 'Ajouter la mission'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
