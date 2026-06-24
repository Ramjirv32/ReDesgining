'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function PlayRedirect() {
    const router = useRouter();

    useEffect(() => {
        router.replace('/?category=play');
    }, [router]);

    return null;
}
