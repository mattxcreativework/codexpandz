import { Link } from 'react-router-dom';
import { timeAgo } from '../lib/format';
import type { Project } from '../types';
import { PencilIcon, TrashIcon } from './icons';

interface ProjectCardProps {
  project: Project;
  onEdit?: (project: Project) => void;
  onDelete?: (project: Project) => void;
}

export function ProjectCard({ project, onEdit, onDelete }: ProjectCardProps) {
  return (
    <article className="project-card">
      <Link to={`/projects/${project.id}`} className="project-card-body">
        <span className="project-mark" aria-hidden="true">
          {project.name.trim().charAt(0).toUpperCase() || 'P'}
        </span>
        <span className="project-name">{project.name}</span>
        <span className="project-description">
          {project.description || 'Sem descrição.'}
        </span>
        <span className="project-meta">Atualizado {timeAgo(project.updatedAt)}</span>
      </Link>

      {(onEdit || onDelete) && (
        <div className="project-actions">
          {onEdit && (
            <button
              type="button"
              className="icon-btn"
              onClick={() => onEdit(project)}
              aria-label={`Editar ${project.name}`}
            >
              <PencilIcon width={15} height={15} />
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              className="icon-btn icon-btn-danger"
              onClick={() => onDelete(project)}
              aria-label={`Excluir ${project.name}`}
            >
              <TrashIcon width={15} height={15} />
            </button>
          )}
        </div>
      )}
    </article>
  );
}
