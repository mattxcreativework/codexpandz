import { Link } from 'react-router-dom';
import { LogoMark } from '../components/Logo';

export function NotFoundPage() {
  return (
    <div className="notfound">
      <LogoMark size={44} />
      <span className="notfound-code">404</span>
      <h1>Página não encontrada</h1>
      <p>O endereço que você tentou acessar não existe ou foi movido.</p>
      <Link to="/" className="btn btn-primary">
        Voltar ao início
      </Link>
    </div>
  );
}
