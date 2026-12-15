import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from 'react';
import { api, errorMessage } from '../lib/api';
import type { Project, ProjectInput } from '../types';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';

interface ProjectsContextValue {
  projects: Project[];
  loading: boolean;
  refresh: () => Promise<void>;
  createProject: (input: ProjectInput) => Promise<Project>;
  updateProject: (projectId: string, input: Partial<ProjectInput>) => Promise<Project>;
  deleteProject: (projectId: string) => Promise<void>;
}

const ProjectsContext = createContext<ProjectsContextValue | null>(null);

function sortByUpdatedAt(projects: Project[]): Project[] {
  return [...projects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function ProjectsProvider({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const { push } = useToast();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.listProjects();
      setProjects(sortByUpdatedAt(data.projects));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (status !== 'authenticated') {
      setProjects([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    api
      .listProjects()
      .then((data) => {
        if (!cancelled) setProjects(sortByUpdatedAt(data.projects));
      })
      .catch((error) => {
        if (!cancelled) push('error', errorMessage(error));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [status, push]);

  const createProject = useCallback(async (input: ProjectInput) => {
    const data = await api.createProject(input);
    setProjects((current) => sortByUpdatedAt([data.project, ...current]));
    return data.project;
  }, []);

  const updateProject = useCallback(
    async (projectId: string, input: Partial<ProjectInput>) => {
      const data = await api.updateProject(projectId, input);
      setProjects((current) =>
        sortByUpdatedAt(
          current.map((project) =>
            project.id === projectId ? data.project : project
          )
        )
      );
      return data.project;
    },
    []
  );

  const deleteProject = useCallback(async (projectId: string) => {
    await api.deleteProject(projectId);
    setProjects((current) => current.filter((project) => project.id !== projectId));
  }, []);

  const value = useMemo(
    () => ({
      projects,
      loading,
      refresh,
      createProject,
      updateProject,
      deleteProject
    }),
    [projects, loading, refresh, createProject, updateProject, deleteProject]
  );

  return <ProjectsContext.Provider value={value}>{children}</ProjectsContext.Provider>;
}

export function useProjects(): ProjectsContextValue {
  const context = useContext(ProjectsContext);
  if (!context) {
    throw new Error('useProjects deve ser usado dentro de ProjectsProvider.');
  }
  return context;
}
