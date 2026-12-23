import express from 'express'
import {mount} from './auth.js'
import browse from './browse.js'
import assistant from './assistant.js'
const app=express()
app.use(express.json({limit:'100kb'}))
browse(app)
assistant(app)
mount(app)
app.use((err,req,res,next)=>{res.status(err.status||500).json({message:err.status?err.message:'Service unavailable. Try again later.'})})
if(!process.env.VERCEL)app.listen(process.env.PORT||4000)
export default app
