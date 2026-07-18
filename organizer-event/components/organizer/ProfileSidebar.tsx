'use client';

import React from 'react';

interface ProfileSidebarProps {
    isOpen: boolean;
    onClose: () => void;
    firstItemLabel?: string;
    activeTab?: 'events' | 'play' | 'dining';
}

export default function ProfileSidebar({ isOpen, onClose, firstItemLabel, activeTab }: ProfileSidebarProps) {
    return null;
}
