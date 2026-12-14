'use client';

import React, { useState, useEffect } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronDown, Ticket, Utensils, Gamepad2, User } from 'lucide-react';
import type { OrganizerSession } from '@/lib/auth/organizer';
import type { UserSession } from '@/lib/auth/user';
import { organizerApi } from '@/lib/api/organizer';

interface UserMenuProps {
    session: OrganizerSession | null;
    userSession: UserSession | null;
    isMenuOpen: boolean;
    onToggleMenu: () => void;
    onUserLogout: () => void;
    onOrganizerLogout: () => void;
    onOpenProfile?: () => void; // optional; UserMenu navigates directly and never invokes this
}

const UserMenu: React.FC<UserMenuProps> = ({
    session,
    userSession,
    isMenuOpen,
    onToggleMenu,
    onUserLogout,
    onOrganizerLogout,
}) => {
    const router = useRouter();
    const [organizerProfilePhoto, setOrganizerProfilePhoto] = useState<string | null>(null);

    useEffect(() => {
        // Clear organizer photo immediately when organizer logs out
        if (!session?.id) {
            setOrganizerProfilePhoto(null);
            return;
        }

        // Load organizer profile photo on mount
        const loadProfilePhoto = async () => {
            try {
                const profile = await organizerApi.getProfile(session.id);
                if (profile?.profilePhoto) {
                    setOrganizerProfilePhoto(profile.profilePhoto);
                }
            } catch (err) {
                // Ignore error if profile doesn't exist
            }
        };

        loadProfilePhoto();

        // Listen for profile photo updates
        const handlePhotoUpdate = (e: Event) => {
            const customEvent = e as CustomEvent;
            setOrganizerProfilePhoto(customEvent.detail);
            // Also refetch from backend to ensure consistency
            organizerApi.getProfile(session.id).then(profile => {
                if (profile?.profilePhoto) {
                    setOrganizerProfilePhoto(profile.profilePhoto);
                }
            }).catch(() => {});
        };

        window.addEventListener('profilePhotoUpdated', handlePhotoUpdate as EventListener);

        return () => {
            window.removeEventListener('profilePhotoUpdated', handlePhotoUpdate as EventListener);
        };
    }, [session?.id]);


    const dashboardHref = session
        ? `/organizer/dashboard?category=${session.vertical}`
        : '/organizer/dashboard';

    return (
        <div className="relative">
            <div
                onClick={onToggleMenu}
                className="h-10 w-10 md:h-[42px] md:w-[42px] rounded-full flex items-center justify-center cursor-pointer transition-all overflow-hidden aspect-square shrink-0 bg-zinc-100"
            >
                {session ? (
                    organizerProfilePhoto ? (
                        <Image
                            src={organizerProfilePhoto}
                            alt="Profile"
                            width={42}
                            height={42}
                            className="w-full h-full rounded-full object-cover"
                        />
                    ) : (
                        <span className="text-zinc-900 text-[14px] font-bold uppercase">
                            {session.email.charAt(0)}
                        </span>
                    )
                ) : userSession ? (
                    userSession.profilePhoto ? (
                        <Image
                            src={userSession.profilePhoto}
                            alt="Profile"
                            width={42}
                            height={42}
                            className="w-full h-full rounded-full object-cover"
                        />
                    ) : (
                        <span className="text-white text-[14px] font-bold uppercase bg-zinc-900 w-full h-full rounded-full flex items-center justify-center">
                            {(userSession.name || 'User').charAt(0).toUpperCase()}
                        </span>
                    )
                ) : (
                    <img src="/profile icon.svg" alt="Profile" className="w-[20px] h-[20px] md:w-[24px] md:h-[24px]" />
                )}
            </div>
        </div>
    );
};

export default UserMenu;
