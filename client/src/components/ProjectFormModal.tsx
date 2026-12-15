import { useEffect, useState, type FormEvent } from 'react';
import { errorMessage } from '../lib/api';
import type { ProjectInput } from '../types';
import { Modal } from './Modal';

interface ProjectFormModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initial?: ProjectInput;
  onClose: () => void;
  onSubmit: (input: ProjectInput) => Promise<void>;
}

export function ProjectFormModal({
  open,
  mode,
  initial,
  onClose,
  onSubmit
}: ProjectFormModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(initial?.name ?? '');
    setDescription(initial?.description ?? '');
    setError(null);
    setSaving(false);
    // Initial values are only applied when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();

    if (!name.trim()) {
      setError('Informe um nome para o projeto.');
      return;
    }

    setSaving(true);
    setError(null);

    try {
      await onSubmit({ name: name.trim(), description: description.trim() });
    } catch (submitError) {
      setError(errorMessage(submitError));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title={mode === 'create' ? 'Novo projeto' : 'Editar projeto'}
      description={
        mode === 'create'
          ? 'Defina um nome e uma descrição curta para começar.'
          : 'Atualize os detalhes deste projeto.'
      }
      onClose={onClose}
    >
      <form className="form" onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="project-name">Nome</label>
          <input
            id="project-name"
            className="input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={80}
            placeholder="Ex.: Assistente de vendas"
            autoFocus
          />
        </div>

        <div className="field">
          <label htmlFor="project-description">
            Descrição <span className="label-hint">(opcional)</span>
          </label>
          <textarea
            id="project-description"
            className="input textarea"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={500}
            rows={3}
            placeholder="Um resumo do que você quer construir."
          />
        </div>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <div className="modal-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            disabled={saving}
          >
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving
              ? 'Salvando…'
              : mode === 'create'
                ? 'Criar projeto'
                : 'Salvar alterações'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
