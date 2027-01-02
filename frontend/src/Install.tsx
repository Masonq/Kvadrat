import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { IconShare2, IconSquareRoundedPlus, IconX } from '@tabler/icons-react'
import { useInstall } from './device'
import { readLS, writeLS } from './lib'
import { Mark } from './Logo'
import { Sheet } from './Sheet'

export function InstallHow({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Kvart на экран телефона">
      <ol className="steps"><li><i><IconShare2 size={22} /></i><span>Нажмите «Поделиться» в меню браузера</span></li><li><i><IconSquareRoundedPlus size={22} /></i><span>Выберите «На экран „Домой“»</span></li><li><i><Mark s={24} /></i><span>Откройте Kvart с экрана. Там же можно включить уведомления</span></li></ol>
    </Sheet>
  )
}
export function InstallCard() {
  const { can, ios, run } = useInstall()
  const [off, setOff] = useState(() => readLS('kvart_noinstall', false))
  const [how, setHow] = useState(false)
  return <>
    <AnimatePresence>{can && !off && <motion.div className="install w-in" exit={{ opacity: 0, scale: 0.96 }}><Mark /><span><b>Kvart на экран телефона</b>Открывается как приложение</span><button className="btn drk sm" onClick={() => (ios ? setHow(true) : run())}>Добавить</button><button className="ib" aria-label="Скрыть" onClick={() => { setOff(true); writeLS('kvart_noinstall', true) }}><IconX size={18} /></button></motion.div>}</AnimatePresence>
    <InstallHow open={how} onClose={() => setHow(false)} /></>
}
