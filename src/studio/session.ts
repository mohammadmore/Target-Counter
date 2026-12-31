import { createContext, useContext } from 'react';
import type { Me, Role } from '../lib/api';

/** The signed-in person. */
export const SessionContext = createContext<Me | null>(null);

export function useMe(): Me {
  const me = useContext(SessionContext);
  if (!me) throw new Error('useMe outside the signed-in studio');
  return me;
}

export const isStudioRole = (role: Role) => role === 'owner' || role === 'admin' || role === 'designer';
export const isAdminRole = (role: Role) => role === 'owner' || role === 'admin';

export const ROLE_NAMES: Record<Role, string> = {
  owner: 'مدیر اصلی',
  admin: 'مدیر استودیو',
  designer: 'طراح',
  manager: 'نمایندهٔ مشتری',
  editor: 'ثبت‌کنندهٔ امتیاز',
};
export const ROLE_HINTS: Record<Exclude<Role, 'owner'>, string> = {
  admin: 'همهٔ کارها، از جمله تنظیمات و حذف دائمی',
  designer: 'ساخت و انتشار صفحه، مشتریان و کاربرانشان',
  manager: 'دیدن گزارش، تأیید طراحی، ثبت امتیاز و مدیریت ثبت‌کننده‌های همان مشتری',
  editor: 'فقط ثبت امتیاز و گزارش صفحه‌های همان مشتری',
};
