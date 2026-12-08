import { getCurrentUser } from '@/lib/api';
import Village from './Village';
import './village.css';

export const metadata = { title: 'Вязьма · Барахолка' };
export default async function Page() {
    const user = await getCurrentUser();
    return <Village admin={user?.role === 'ADMIN'} />;
}
