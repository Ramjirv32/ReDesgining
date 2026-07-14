'use client';

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { importLayoutJson, emptyLayout } from '@/layout-editor/features/layout-builder/lib/layoutSerializer';
import type { LayoutDocument } from '@/layout-editor/features/layout-builder/types/layout.types';
import { useRouter } from 'next/navigation';

// Dynamically import LayoutBuilder to avoid canvas/Konva SSR errors
const LayoutBuilder = dynamic(
    () => import('@/layout-editor/features/layout-builder/components/LayoutBuilder').then(m => m.LayoutBuilder),
    { ssr: false }
);

export default function TicketLayoutEditorPage() {
    const router = useRouter();
    const [initialLayout, setInitialLayout] = useState<LayoutDocument | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        // Read layout from sessionStorage if editing existing layout
        const savedJson = sessionStorage.getItem('ticket-layout-json');
        if (savedJson) {
            try {
                const doc = importLayoutJson(savedJson);
                setInitialLayout(doc);
            } catch (e) {
                console.error("Failed to parse saved layout JSON:", e);
                setInitialLayout(emptyLayout());
            }
        } else {
            setInitialLayout(emptyLayout());
        }
        setLoading(false);
    }, []);

    const handleSave = (layout: LayoutDocument) => {
        // 1. Serialize and save the layout elements JSON
        const layoutJson = JSON.stringify({
            elements: layout.elements
        });
        sessionStorage.setItem('ticket-layout-json', layoutJson);

        // 2. Fetch draft categories to preserve image uploads if name matches
        let draftCategories: any[] = [];
        try {
            const returnUrl = sessionStorage.getItem('ticket-editor-return-url') || '';
            let draftStr = '';
            if (returnUrl.includes('/edit/')) {
                const id = returnUrl.split('/').pop();
                draftStr = sessionStorage.getItem(`event-edit-draft-${id}`) || '';
            } else {
                draftStr = sessionStorage.getItem('event-create-draft') || '';
            }
            if (draftStr) {
                const draft = JSON.parse(draftStr);
                if (draft.ticketCategories) {
                    draftCategories = draft.ticketCategories;
                }
            }
        } catch (e) {
            console.error("Error loading draft categories:", e);
        }

        // 3. Map zones to ticket categories
        const categories = layout.elements
            .filter((el: any) => el.type === 'section' && el.name && el.name.toUpperCase() !== 'RAMP')
            .map((el: any) => {
                const existing = draftCategories.find(c => c.name.toUpperCase() === el.name.toUpperCase());
                return {
                    name: el.name,
                    price: String(el.price ?? ''),
                    capacity: String(el.capacity ?? ''),
                    image_url: existing ? (existing.image_url || '') : '',
                    has_image: existing ? !!existing.has_image : false
                };
            });

        sessionStorage.setItem('ticket-layout-categories', JSON.stringify(categories));
        sessionStorage.setItem('is-layout-based', 'true');

        // 4. Redirect back
        const returnUrl = sessionStorage.getItem('ticket-editor-return-url') || '/events/create';
        router.push(returnUrl);
    };

    const handleBack = () => {
        const returnUrl = sessionStorage.getItem('ticket-editor-return-url') || '/events/create';
        router.push(returnUrl);
    };

    if (loading || !initialLayout) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-background">
                <div className="text-center space-y-4">
                    <div className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
                    <p className="text-sm text-muted-foreground">Loading Layout Editor...</p>
                </div>
            </div>
        );
    }

    return (
        <div className="w-screen h-screen overflow-hidden">
            <LayoutBuilder
                initialLayout={initialLayout}
                initialId={initialLayout.id}
                onSave={handleSave}
                onBack={handleBack}
            />
        </div>
    );
}
