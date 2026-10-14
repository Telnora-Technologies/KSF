import React from 'react'
import { MyAdvancesCard } from '../MyAdvancesCard'
import { FinPage } from '../ui'

// "My advances" as a whole screen: where a notification about an advance opens, for any signed-in person.
// It only ever shows the person's OWN advances (the server answers nothing else).
const MyAdvancesScreen = () => (
  <FinPage title="My advances" subtitle="Money Finance gave you" icon="cash">
    <MyAdvancesCard showEmpty />
  </FinPage>
)

export default MyAdvancesScreen
