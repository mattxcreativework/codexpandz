import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState } from '../components/EmptyState';
import { ProjectCard } from '../components/ProjectCard';
import { ProjectFormModal } from '../components/ProjectFormModal';
import { FolderIcon, PlusIcon } from '../components/icons';
import { useProjects } from '../context/ProjectsContext';
import { useToast } from '../context/ToastContext';
import { errorMessage } from '../lib/api';
import type { Project, ProjectInput } from '../types';

export function ProjectsPage() {
  const { projects, loading, createProject, updateProject, deleteProject } =
    useProjects();
  const { push } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [createOpen, setCreateOpen] = useState(searchParams.get('new') === '1');
  const [editing, setEditing] = useState<Project | null>(null);
  const [deleting, setDeleting] = useState<Project | null>(null);
  const [removing, setRemoving] = useState(false);

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setCreateOpen(true);
    }
  }, [searchParams]);

  const closeCreate = () => {
    setCreateOpen(false);
    if (searchParams.get('new') === '1') {
      setSearchParams({}, { replace: true });
    }
  };

  const handleCreate = async (input: ProjectInput) => {
    const project = await createProject(input);
    push('success', 'Projeto criado com sucesso.');
    closeCreate();
    navigate(`/projects/${project.id}`);
  };

  const handleEdit = async (input: ProjectInput) => {
    if (!editing) return;
    await updateProject(editing.id, input);
    push('success', 'Projeto atualizado.');
    setEditing(null);
  };

  const handleDelete = async () => {
    if (!deleting) return;
    setRemoving(true);

    try {
      await deleteProject(deleting.id);
      push('success', 'Projeto excluído.');
      setDeleting(null);
    } catch (error) {
      push('error', errorMessage(error));
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div className="page-inner">
      <header className="page-head page-head-row">
        <div>
          <span className="eyebrow">Organização</span>
          <h1 className="page-title">Seus projetos</h1>
          <p className="page-subtitle">
            {loading
              ? 'Carregando…'
              : `${projects.length} ${projects.length === 1 ? 'projeto' : 'projetos'} no seu espaço.`}
          </p>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setCreateOpen(true)}
        >
          <PlusIcon width={17} height={17} />
          Novo projeto
        </button>
      </header>

      {loading ? (
        <div className="card-grid">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="project-card skeleton-card" />
          ))}
        </div>
      ) : projects.length === 0 ? (
        <EmptyState
          icon={<FolderIcon width={22} height={22} />}
          title="Nenhum projeto por aqui"
          description="Crie seu primeiro projeto e ele ficará disponível apenas para a sua conta."
          action={
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setCreateOpen(true)}
            >
              <PlusIcon width={16} height={16} />
              Criar projeto
            </button>
          }
        />
      ) : (
        <div className="card-grid">
          {projects.map((project) => (
            <ProjectCard
              key={project.id}
              project={project}
              onEdit={setEditing}
              onDelete={setDeleting}
            />
          ))}
        </div>
      )}

      <ProjectFormModal
        open={createOpen}
        mode="create"
        onClose={closeCreate}
        onSubmit={handleCreate}
      />

      <ProjectFormModal
        open={editing !== null}
        mode="edit"
        initial={
          editing
            ? { name: editing.name, description: editing.description }
            : undefined
        }
        onClose={() => setEditing(null)}
        onSubmit={handleEdit}
      />

      <ConfirmDialog
        open={deleting !== null}
        title="Excluir projeto"
        message={
          deleting
            ? `Tem certeza que deseja excluir “${deleting.name}”? Esta ação não pode ser desfeita.`
            : ''
        }
        busy={removing}
        onCancel={() => setDeleting(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
