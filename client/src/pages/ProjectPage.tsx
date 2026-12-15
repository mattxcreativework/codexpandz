import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState } from '../components/EmptyState';
import { ProjectFormModal } from '../components/ProjectFormModal';
import {
  ArrowRightIcon,
  CodeIcon,
  EyeIcon,
  FolderIcon,
  LayersIcon,
  LockIcon,
  PencilIcon,
  SparklesIcon,
  TrashIcon
} from '../components/icons';
import { useProjects } from '../context/ProjectsContext';
import { useToast } from '../context/ToastContext';
import { ApiError, api, errorMessage } from '../lib/api';
import { formatDate } from '../lib/format';
import type { Project, ProjectInput } from '../types';

const UPCOMING_FEATURES = [
  {
    icon: <CodeIcon />,
    title: 'Code Builder',
    text: 'Criação e edição de código com assistência de IA.'
  },
  {
    icon: <EyeIcon />,
    title: 'Live Preview',
    text: 'Visualização do projeto em tempo real.'
  },
  {
    icon: <LayersIcon />,
    title: 'Smart Context',
    text: 'Compreensão do contexto completo do projeto.'
  },
  {
    icon: <SparklesIcon />,
    title: 'XpandzCopilot',
    text: 'Copiloto de programação integrado ao fluxo.'
  }
];

export function ProjectPage() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const { updateProject, deleteProject } = useProjects();
  const { push } = useToast();

  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [removing, setRemoving] = useState(false);

  useEffect(() => {
    if (!projectId) return;

    let cancelled = false;
    setLoading(true);
    setError(null);

    api
      .getProject(projectId)
      .then((data) => {
        if (!cancelled) setProject(data.project);
      })
      .catch((loadError) => {
        if (cancelled) return;
        setError(
          loadError instanceof ApiError && loadError.status === 404
            ? 'Projeto não encontrado.'
            : errorMessage(loadError)
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [projectId]);

  if (loading) {
    return (
      <div className="page-inner">
        <div className="boot-inline">
          <span className="spinner" aria-hidden="true" />
          <span>Carregando projeto…</span>
        </div>
      </div>
    );
  }

  if (error || !project) {
    return (
      <div className="page-inner">
        <EmptyState
          icon={<FolderIcon width={22} height={22} />}
          title="Projeto indisponível"
          description={error ?? 'Projeto não encontrado.'}
          action={
            <Link to="/projects" className="btn btn-secondary">
              Voltar aos projetos
            </Link>
          }
        />
      </div>
    );
  }

  const handleEdit = async (input: ProjectInput) => {
    const updated = await updateProject(project.id, input);
    setProject(updated);
    push('success', 'Projeto atualizado.');
    setEditing(false);
  };

  const handleDelete = async () => {
    setRemoving(true);

    try {
      await deleteProject(project.id);
      push('success', 'Projeto excluído.');
      navigate('/projects', { replace: true });
    } catch (deleteError) {
      push('error', errorMessage(deleteError));
    } finally {
      setRemoving(false);
    }
  };

  const current = project;

  return (
    <div className="page-inner">
      <Link to="/projects" className="back-link">
        <ArrowRightIcon width={14} height={14} className="back-icon" />
        Projetos
      </Link>

      <header className="page-head page-head-row">
        <div className="project-head-main">
          <span className="project-mark project-mark-lg" aria-hidden="true">
            {current.name.trim().charAt(0).toUpperCase() || 'P'}
          </span>
          <div>
            <h1 className="page-title">{current.name}</h1>
            <p className="page-subtitle">
              {current.description || 'Sem descrição.'}
            </p>
            <span className="page-meta">
              Criado em {formatDate(current.createdAt)}
            </span>
          </div>
        </div>

        <div className="head-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setEditing(true)}
          >
            <PencilIcon width={15} height={15} />
            Editar
          </button>
          <button
            type="button"
            className="btn btn-danger-ghost"
            onClick={() => setDeleting(true)}
          >
            <TrashIcon width={15} height={15} />
            Excluir
          </button>
        </div>
      </header>

      <section className="workspace">
        <div className="workspace-head">
          <div>
            <h2>Workspace</h2>
            <p>
              O editor e as ferramentas de IA serão conectados nas próximas etapas.
            </p>
          </div>
          <span className="badge">Passo 1</span>
        </div>

        <div className="workspace-placeholder">
          <span className="workspace-lock">
            <LockIcon width={20} height={20} />
          </span>
          <p>Área reservada para o ambiente de desenvolvimento.</p>
          <span className="workspace-note">
            Nada aqui é funcional ainda — sem simulações.
          </span>
        </div>
      </section>

      <section>
        <div className="section-head">
          <h2>Próximas capacidades</h2>
          <span className="section-note">Planejadas para as próximas etapas</span>
        </div>

        <div className="feature-grid">
          {UPCOMING_FEATURES.map((feature) => (
            <div key={feature.title} className="feature-card">
              <span className="feature-icon">{feature.icon}</span>
              <div>
                <div className="feature-title-row">
                  <strong>{feature.title}</strong>
                  <span className="badge badge-soon">Planejado</span>
                </div>
                <p>{feature.text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <ProjectFormModal
        open={editing}
        mode="edit"
        initial={{ name: current.name, description: current.description }}
        onClose={() => setEditing(false)}
        onSubmit={handleEdit}
      />

      <ConfirmDialog
        open={deleting}
        title="Excluir projeto"
        message={`Tem certeza que deseja excluir “${current.name}”? Esta ação não pode ser desfeita.`}
        busy={removing}
        onCancel={() => setDeleting(false)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
