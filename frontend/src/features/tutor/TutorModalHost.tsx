import React, { useEffect } from 'react'
import { TourModalScope } from './TourTarget'
import { TutorOverlay } from './TutorOverlay'
import { pushTutorModal } from './tutorEvents'

// Put this INSIDE the content of a pop-up (Modal). A pop-up is drawn above everything, even the tutor,
// so while it is open the tutor draws a second copy of itself inside it and the main copy steps aside.
// Targets marked inside the pop-up are found by that inner copy.
export const TutorModalHost: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  useEffect(() => pushTutorModal(), [])
  return (
    <TourModalScope>
      {children}
      <TutorOverlay inModal />
    </TourModalScope>
  )
}

export default TutorModalHost
