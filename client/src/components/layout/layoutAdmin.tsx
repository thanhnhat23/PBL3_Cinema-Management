'use client';

import React from "react";
import dynamic from "next/dynamic";
import { LayoutKey } from "@/stores/useLayoutStore";

const LayoutOverview = dynamic(() => import("./LayoutAdmin/layoutOverview").then(m => m.LayoutOverview), { ssr: false });
const LayoutMovie = dynamic(() => import("./LayoutAdmin/layoutMovie"), { ssr: false });
const LayoutTicket = dynamic(() => import("./LayoutAdmin/layoutTicket"), { ssr: false });
const LayoutShowtimes = dynamic(() => import("./LayoutAdmin/layoutShowtimes"), { ssr: false });
const LayoutLocation = dynamic(() => import("./LayoutAdmin/layoutLocation"), { ssr: false });
const LayoutUsers = dynamic(() => import("./LayoutAdmin/layoutUsers"), { ssr: false });
const LayoutSyncData = dynamic(() => import("./LayoutAdmin/layoutSyncData"), { ssr: false });
const LayoutStatistics = dynamic(() => import("./LayoutAdmin/layoutStatistics"), { ssr: false });
const LayoutFood = dynamic(() => import("./LayoutAdmin/layoutFoods"), { ssr: false });
const LayoutTrash = dynamic(() => import("./LayoutAdmin/layoutTrash"), { ssr: false });

export const LayoutAdmin = React.memo(({
    openLayout,
    selectValue
}: {
    openLayout: LayoutKey;
    selectValue: string;
}) => {
    return (
        <div className="p-4">
            {openLayout === "stats" && <LayoutOverview selectValue={selectValue} />}
            {openLayout === "movies" && <LayoutMovie />}
            {openLayout === "tickets" && <LayoutTicket />}
            {openLayout === "showtimes" && <LayoutShowtimes />}
            {openLayout === "cinemas" && <LayoutLocation />}
            {openLayout === "users" && <LayoutUsers />}
            {openLayout === "sync" && <LayoutSyncData />}
            {openLayout === "revenue" && <LayoutStatistics />}
            {openLayout === "foods" && <LayoutFood />}
            {openLayout === "trash" && <LayoutTrash />}
        </div>
    )
})

LayoutAdmin.displayName = "LayoutAdmin";